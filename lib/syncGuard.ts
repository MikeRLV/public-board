import { NextResponse } from 'next/server';
import dayjs from 'dayjs';
import { supabaseServer } from '@/lib/supabaseServer';

// Gate for the public /api/*/sync routes. Anyone can call them, so before a route
// starts a scrape or an API import it must pass:
//   1. shape checks: a plausible LoCAL slug and a month within a sane window;
//   2. a database-backed throttle (claim_sync): the same source + city + month runs
//      at most once per 10 minutes for ALL visitors, with a global cap per minute.
// Returns a response to send back when the sync should not run, or null to proceed.
const CITY = /^[a-z0-9][a-z0-9+-]{0,49}$/;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

export async function guardSync(source: string, citySlug: unknown, month: unknown): Promise<NextResponse | null> {
  if (typeof citySlug !== 'string' || !CITY.test(citySlug)) {
    return NextResponse.json({ error: 'invalid citySlug' }, { status: 400 });
  }
  if (typeof month !== 'string' || !MONTH.test(month)) {
    return NextResponse.json({ error: 'invalid month' }, { status: 400 });
  }
  const monthsAway = dayjs(`${month}-01`).diff(dayjs().startOf('month'), 'month');
  if (monthsAway < -3 || monthsAway > 24) {
    return NextResponse.json({ status: 'out_of_range', citySlug, month });
  }

  const { data, error } = await supabaseServer.rpc('claim_sync', {
    p_source: source,
    p_city: citySlug,
    p_month: month,
  });
  // If the throttle itself is unavailable (e.g. local dev without the secret key),
  // let the sync through rather than break the calendar.
  if (!error && data === false) {
    return NextResponse.json({ status: 'throttled', citySlug, month });
  }
  return null;
}
