-- Venue clock time: one meaning for event_start, and a guard that keeps event_date in step.
--
-- Rule (lib/eventTime.ts, and scrapers/timeutil.py in the scraper repo):
--   event_start = the venue's own clock time (always written with a "+00:00" label)
--   event_date  = the date part of that clock time
--
-- Before this, Dice and NTDLV stored the real UTC moment while every other source stored
-- venue clock time, and an old fix-up that read clock-time rows as moments left 376 rows
-- one day early.
--
-- Run ONLY after the scraper containers are rebuilt from scraper commit 0f5b182 or later.
-- Replace :cutoff in Part A with the UTC time of that rebuild: rows a rebuilt scraper has
-- written since then are already clock time and must not be shifted again.

-- ---------------------------------------------------------------------------------------
-- Part A. Old Dice and NTDLV rows: UTC moment -> venue clock time.
-- ---------------------------------------------------------------------------------------
update public.flyers f
set event_start = (f.event_start at time zone z.tz) at time zone 'UTC'
from (values
  ('las-vegas', 'America/Los_Angeles'), ('los-angeles', 'America/Los_Angeles'),
  ('san-francisco', 'America/Los_Angeles'), ('san-diego', 'America/Los_Angeles'),
  ('new-york', 'America/New_York'), ('jersey-city', 'America/New_York'),
  ('atlanta', 'America/New_York'), ('miami', 'America/New_York'), ('boston', 'America/New_York'),
  ('washington-dc', 'America/New_York'), ('durham', 'America/New_York'),
  ('detroit', 'America/Detroit'), ('bloomington', 'America/Indiana/Indianapolis'),
  ('chicago', 'America/Chicago'), ('austin', 'America/Chicago'), ('new-orleans', 'America/Chicago')
) as z(slug, tz)
where f.source in ('dice', 'ntdlv')
  and f.city_slug[1] = z.slug
  and f.event_start is not null
  and coalesce(f.cached_at, f.created_at) < :cutoff;   -- e.g. '2026-12-14 02:00:00+00'

-- ---------------------------------------------------------------------------------------
-- Part B. Wherever the day and the start time still disagree, the start time is right.
-- (Checked against titles that name their weekday: "TOUR Championship - Friday" had a
-- Friday start time and a Thursday event_date.)
-- ---------------------------------------------------------------------------------------
update public.flyers
set event_date = (event_start at time zone 'UTC')::date
where event_start is not null
  and event_date is distinct from (event_start at time zone 'UTC')::date;

-- ---------------------------------------------------------------------------------------
-- Part C. The guard: a row whose day and start time disagree is refused.
-- ---------------------------------------------------------------------------------------
alter table public.flyers
  add constraint flyers_day_matches_start
  check (event_start is null or (event_date is not null and event_date = (event_start at time zone 'UTC')::date));

comment on column public.flyers.event_start is
  'The venue''s own clock time. Always written with +00:00; the zone label is not meaningful. Never convert it for display.';
comment on column public.flyers.event_date is
  'The venue''s calendar day: the date part of event_start. Enforced by flyers_day_matches_start.';
