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
--   PART B  run ONLY AFTER the scrapers (C:\path\.env  SUPABASE_KEY) and Vercel
--           (SUPABASE_SECRET_KEY) use a Supabase SECRET key. Until then the
--           importers still rely on the open rules that Part B removes.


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
-- PART B   (only after the importers use a SECRET key -- see the top)
-- =========================================================================

-- B1. Nobody updates events with the public key. Importers use the secret key, which
--     bypasses these rules; visitors use add_flyer_local / vote_on_tag.
-- drop policy if exists "Public update flyers" on public.flyers;

-- B2. Visitors may still POST a flyer, but only a plain user post: no import fields,
--     no promoted flag, no ticket link, sane lengths, and an image from our own bucket.
-- drop policy if exists "Public Insert Flyers"            on public.flyers;
-- drop policy if exists "Allow public insert to any town" on public.flyers;
-- create policy "Public can post a flyer" on public.flyers
--   for insert to anon, authenticated
--   with check (
--         external_id is null
--     and source is null
--     and promoted = false
--     and ticket_url is null
--     and coalesce(is_cached, false) = false
--     and cached_at is null
--     and event_end is null
--     and char_length(title) between 1 and 200
--     and char_length(location_name) between 1 and 200
--     and char_length(coalesce(description, '')) <= 5000
--     and char_length(coalesce(price, '')) <= 60
--     and char_length(coalesce(town_name, '')) <= 60
--     and array_length(city_slug, 1) between 1 and 10
--     and array_to_string(city_slug, ',') ~ '^[a-z0-9+,-]{1,400}$'
--     and event_date is not null
--     and event_date between current_date - 1 and current_date + 730
--     and (image_url is null
--          or image_url like 'https://omotngyhvqfqdqfwvhzg.supabase.co/storage/v1/object/public/flyers/%')
--   );

-- After Part B, /api/notion-webhook can no longer write (it has no authentication and
-- must never be given the secret key). Delete that route if it is no longer used.
