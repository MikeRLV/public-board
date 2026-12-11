-- Lock down what the PUBLIC key can write.
--
-- Background: every table had row-level security switched on, but every rule was
-- "allow". The public key ships in each visitor's browser, so anyone could rewrite
-- any event, set any vote count, or delete uploaded flyers without using the site.
--
-- Run in the Supabase SQL editor. Each part is safe to run more than once.
--
--   PART A  APPLIED 2026-12-10 (dry-run in a rolled-back transaction first).
--           Nothing the site or the scrapers do depends on what it removes.
--           "Add to other LoCAL" calls add_flyer_local, which Part A creates.
--   PART B  APPLIED 2026-12-11, once the scrapers and Vercel were using the
--           Supabase SECRET key (the importers relied on the old open rules).


-- =========================================================================
-- PART A
-- =========================================================================

-- A1. Nobody deletes uploaded flyers with the public key. (Applied 2026-12-10.)
drop policy if exists "Public Delete" on storage.objects;

-- A2. Remove the old 3-argument vote function: it took any "increment" with no
--     voter tracking, so one call could add a million votes. Nothing calls it.
drop function if exists public.vote_on_tag(uuid, text, integer);

-- A3. Voting goes through this function only. It now runs with the owner's rights
--     (security definer), so the vote tables themselves can be closed (A4).
--     New limits: a vote is +1 or -1, tag names are 1-60 characters, the event
--     must exist. Same argument names as before, so no caller changes.
create or replace function public.vote_on_tag(
  target_flyer_id uuid,
  target_tag_name text,
  vote_val integer,
  voter_id text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  clean_tag text := btrim(target_tag_name);
  target_tag_id bigint;
  previous_vote int;
  vote_diff int;
begin
  if vote_val is null or vote_val not in (-1, 1) then
    raise exception 'vote_val must be 1 or -1';
  end if;
  if clean_tag is null or char_length(clean_tag) not between 1 and 60 then
    raise exception 'tag name must be 1-60 characters';
  end if;
  if voter_id is null or char_length(voter_id) not between 1 and 80 then
    raise exception 'voter_id is required';
  end if;
  if not exists (select 1 from flyers f where f.id = target_flyer_id) then
    raise exception 'unknown event';
  end if;

  -- A. Ensure the tag exists
  insert into tags (name) values (clean_tag)
  on conflict (name) do nothing;

  select t.id into target_tag_id from tags t where t.name = clean_tag;

  -- B. Has this voter already voted on this tag for this event?
  select v.vote_value into previous_vote
  from flyer_tag_votes v
  where v.user_id = voter_id
    and v.flyer_id = target_flyer_id
    and v.tag_id = target_tag_id;

  previous_vote := coalesce(previous_vote, 0);
  if previous_vote = vote_val then
    return; -- no change
  end if;

  vote_diff := vote_val - previous_vote;

  -- C. Record the individual vote
  insert into flyer_tag_votes (user_id, flyer_id, tag_id, vote_value)
  values (voter_id, target_flyer_id, target_tag_id, vote_val)
  on conflict (user_id, flyer_id, tag_id)
  do update set vote_value = excluded.vote_value;

  -- D. Update the public total
  insert into flyer_tags (flyer_id, tag_id, vote_count)
  values (target_flyer_id, target_tag_id, vote_val)
  on conflict (flyer_id, tag_id)
  do update set vote_count = flyer_tags.vote_count + vote_diff;
end;
$$;

grant execute on function public.vote_on_tag(uuid, text, integer, text) to anon, authenticated, service_role;

-- A4. Close direct writes to the vote and tag tables. Reading tags and totals stays
--     public; the per-voter ledger (which lists every voter id) becomes private.
drop policy if exists "Public insert flyer_tags"  on public.flyer_tags;
drop policy if exists "Public update flyer_tags"  on public.flyer_tags;
drop policy if exists "Public insert vote ledger" on public.flyer_tag_votes;
drop policy if exists "Public update vote ledger" on public.flyer_tag_votes;
drop policy if exists "Public select vote ledger" on public.flyer_tag_votes;
drop policy if exists "Public Insert Tags"        on public.tags;

-- A5. "Add to other LoCAL" (and merging a duplicate post) through a function that can
--     only append ONE valid LoCAL name to an event, up to 10 per event.
create or replace function public.add_flyer_local(target_flyer_id uuid, local_slug text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  clean text := lower(btrim(local_slug));
begin
  if clean is null or clean !~ '^[a-z0-9][a-z0-9+-]{0,49}$' then
    raise exception 'invalid LoCAL name';
  end if;

  update flyers f
  set city_slug = array_append(f.city_slug, clean)
  where f.id = target_flyer_id
    and not (f.city_slug @> array[clean])
    and coalesce(array_length(f.city_slug, 1), 0) < 10;
end;
$$;

grant execute on function public.add_flyer_local(uuid, text) to anon, authenticated, service_role;

-- A6. Tables the site does not write to from the browser: stop public inserts.
--     (Re-create a narrower rule if a "request a city" form is added later.)
drop policy if exists "Public Insert Cities"       on public.cities;
drop policy if exists "Allow public insert access" on public.venues;
drop policy if exists "Public Insert Requests"     on public.city_requests;


-- =========================================================================
-- PART B   APPLIED 2026-12-11, after the scrapers (C:\path\.env SUPABASE_KEY) and
--          Vercel (SUPABASE_SECRET_KEY) were switched to the Supabase secret key.
--          Dry-run first as the anon role in a rolled-back transaction.
-- =========================================================================

-- B1. Nobody updates events with the public key. Importers use the secret key, which
--     bypasses these rules; visitors use add_flyer_local / vote_on_tag.
drop policy if exists "Public update flyers" on public.flyers;

-- B2. Visitors may still POST a flyer, but only a plain user post: no import fields,
--     no promoted flag, no ticket link, sane lengths, and an image from our own bucket.
--     Notes from the dry run: `source` defaults to 'user' for visitor posts (so the
--     rule allows NULL or 'user'), and Postgres regex repetition counts stop at 255
--     (so the length of the LoCAL list is checked separately).
drop policy if exists "Public Insert Flyers"            on public.flyers;
drop policy if exists "Allow public insert to any town" on public.flyers;
drop policy if exists "Public can post a flyer"         on public.flyers;
create policy "Public can post a flyer" on public.flyers
  for insert to anon, authenticated
  with check (
        external_id is null
    and coalesce(source, 'user') = 'user'
    and promoted = false
    and ticket_url is null
    and coalesce(is_cached, false) = false
    and cached_at is null
    and event_end is null
    and char_length(title) between 1 and 200
    and char_length(location_name) between 1 and 200
    and char_length(coalesce(description, '')) <= 5000
    and char_length(coalesce(price, '')) <= 60
    and char_length(coalesce(town_name, '')) <= 60
    and array_length(city_slug, 1) between 1 and 10
    and array_to_string(city_slug, ',') ~ '^[a-z0-9+,-]+$'
    and char_length(array_to_string(city_slug, ',')) <= 400
    and event_date is not null
    and event_date between current_date - 1 and current_date + 730
    and (image_url is null
         or image_url like 'https://omotngyhvqfqdqfwvhzg.supabase.co/storage/v1/object/public/flyers/%')
  );

-- Since Part B, /api/notion-webhook can no longer write (it has no authentication and
-- must never be given the secret key). Delete that route if it is no longer used.


-- =========================================================================
-- PART C   APPLIED 2026-12-11. Server-side throttles used by the API routes.
--          Both tables have row-level security on and no rules, and both functions
--          are executable by the service role only, so only the server can use them.
-- =========================================================================

-- C1. One sync per source + city + month per 10 minutes for ALL visitors, with a
--     global cap of 300 claims per minute (lib/syncGuard.ts).
create table if not exists public.sync_log (
  source    text not null,
  city_slug text not null,
  month     text not null,
  last_run  timestamptz not null default now(),
  primary key (source, city_slug, month)
);
alter table public.sync_log enable row level security;

create or replace function public.claim_sync(p_source text, p_city text, p_month text)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  recent int;
begin
  if exists (select 1 from sync_log s
             where s.source = p_source and s.city_slug = p_city and s.month = p_month
               and s.last_run > now() - interval '10 minutes') then
    return false;
  end if;
  select count(*) into recent from sync_log s where s.last_run > now() - interval '1 minute';
  if recent >= 300 then
    return false;
  end if;
  insert into sync_log (source, city_slug, month, last_run)
  values (p_source, p_city, p_month, now())
  on conflict (source, city_slug, month) do update set last_run = now();
  return true;
end;
$$;
revoke all on function public.claim_sync(text, text, text) from public, anon, authenticated;
grant execute on function public.claim_sync(text, text, text) to service_role;

-- C2. Generic fixed-window rate limiter (votes, "add to other LoCAL").
--     Returns true while the bucket is within its limit.
create table if not exists public.rate_limits (
  bucket       text primary key,
  window_start timestamptz not null default now(),
  hits         integer not null default 0
);
alter table public.rate_limits enable row level security;

create or replace function public.hit_rate_limit(p_bucket text, p_limit integer, p_window_seconds integer)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  cur int;
begin
  insert into rate_limits as r (bucket, window_start, hits)
  values (p_bucket, now(), 1)
  on conflict (bucket) do update
    set hits = case when r.window_start < now() - make_interval(secs => p_window_seconds)
                    then 1 else r.hits + 1 end,
        window_start = case when r.window_start < now() - make_interval(secs => p_window_seconds)
                            then now() else r.window_start end
  returning r.hits into cur;
  return cur <= p_limit;
end;
$$;
revoke all on function public.hit_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.hit_rate_limit(text, integer, integer) to service_role;

-- C3. Exact-title lookups ("add tag" applies to every listing of a show) timed out
--     for lack of an index.
create index if not exists idx_flyers_title on public.flyers (title);


-- =========================================================================
-- PART D   APPLIED 2026-12-11, after the site moved voting and "add to other LoCAL"
--          to /api/vote and /api/add-local. The browser can no longer call these
--          functions directly; only the server (service role) and the scrapers can.
-- =========================================================================
revoke execute on function public.vote_on_tag(uuid, text, integer, text) from public, anon, authenticated;
grant  execute on function public.vote_on_tag(uuid, text, integer, text) to service_role;
revoke execute on function public.add_flyer_local(uuid, text) from public, anon, authenticated;
grant  execute on function public.add_flyer_local(uuid, text) to service_role;


-- =========================================================================
-- PART E   APPLIED 2026-12-11, after posting moved to /api/upload-url and
--          /api/post-flyer. From here the public key can only READ.
-- =========================================================================

-- E1. No more inserts into flyers with the public key: posts are validated, rate
--     limited and written by the server.
drop policy if exists "Public can post a flyer" on public.flyers;

-- E2. No more uploads or file listing with the public key. The server hands out
--     one-time signed upload slots; images are still served from their public URLs.
drop policy if exists "Public Upload" on storage.objects;
drop policy if exists "Public Access" on storage.objects;

-- E3. One user post per title (ignoring case and spacing) per date. A safety net for
--     the duplicate check in /api/post-flyer. Scoped to user posts on purpose:
--     imports legitimately repeat a title on a date (several showtimes, or the same
--     show from two sources; 6,756 such groups existed when this was written), so
--     the all-rows index planned in flyers_dedupe_title_date.sql would break imports.
create unique index if not exists flyers_user_title_date_unique
  on public.flyers (lower(regexp_replace(btrim(title), '\s+', ' ', 'g')), event_date)
  where external_id is null;


-- =========================================================================
-- PART F   APPLIED 2026-12-11. Bulk tag import for the Ticketmaster route.
-- =========================================================================
-- Casts +1 for every {flyer_id, tag} item as the given voter, in one call. An item
-- that fails (unknown event, over-long tag) is skipped. Server only.
create or replace function public.import_tags(p_items jsonb, p_voter text)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  item jsonb;
  n integer := 0;
begin
  for item in select * from jsonb_array_elements(p_items) loop
    begin
      perform vote_on_tag((item->>'flyer_id')::uuid, item->>'tag', 1, p_voter);
      n := n + 1;
    exception when others then
      null;
    end;
  end loop;
  return n;
end;
$$;
revoke all on function public.import_tags(jsonb, text) from public, anon, authenticated;
grant execute on function public.import_tags(jsonb, text) to service_role;
