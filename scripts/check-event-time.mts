// Checks for lib/eventTime.ts. Run:  node --experimental-strip-types scripts/check-event-time.mts
// The same cases live in the scraper repo (tests/test_timeutil.py); keep them in step.
import { venueTime, venueEnd, eventDay } from '../lib/eventTime.ts';

const LA = 'America/Los_Angeles';
const NY = 'America/New_York';

const CASES: [string, string | null, string, string][] = [
  ['2027-01-09T19:00:00', null, '2027-01-09T19:00:00+00:00', '2027-01-09'],
  ['2027-01-09T19:00:00', LA, '2027-01-09T19:00:00+00:00', '2027-01-09'],
  ['2027-01-09 19:00', null, '2027-01-09T19:00:00+00:00', '2027-01-09'],
  ['2027-01-09T23:30:00.000', null, '2027-01-09T23:30:00+00:00', '2027-01-09'],
  ['2027-01-09', null, '2027-01-09T00:00:00+00:00', '2027-01-09'],
  ['2027-01-09', LA, '2027-01-09T00:00:00+00:00', '2027-01-09'],
  ['2026-07-04T22:00:00-07:00', null, '2026-07-04T22:00:00+00:00', '2026-07-04'],
  ['2026-07-04T22:00:00-0700', null, '2026-07-04T22:00:00+00:00', '2026-07-04'],
  ['2026-07-04T22:00:00-07:00', LA, '2026-07-04T22:00:00+00:00', '2026-07-04'],
  ['2026-07-04T22:00:00-04:00', LA, '2026-07-04T19:00:00+00:00', '2026-07-04'],
  ['2026-07-05T05:00:00Z', LA, '2026-07-04T22:00:00+00:00', '2026-07-04'],
  ['2026-07-05T05:00:00+00:00', LA, '2026-07-04T22:00:00+00:00', '2026-07-04'],
  ['2026-07-05T05:00:00.000Z', LA, '2026-07-04T22:00:00+00:00', '2026-07-04'],
  ['2027-01-10T06:00:00Z', LA, '2027-01-09T22:00:00+00:00', '2027-01-09'],
  ['2027-01-10T03:00:00Z', NY, '2027-01-09T22:00:00+00:00', '2027-01-09'],
  ['2027-03-14T09:30:00Z', LA, '2027-03-14T01:30:00+00:00', '2027-03-14'],
  ['2027-03-14T10:30:00Z', LA, '2027-03-14T03:30:00+00:00', '2027-03-14'],
  ['2027-01-01T07:59:00Z', LA, '2026-12-31T23:59:00+00:00', '2026-12-31'],
  ['2027-02-01T04:00:00Z', NY, '2027-01-31T23:00:00+00:00', '2027-01-31'],
];

const REFUSED: [unknown, string | null][] = [
  ['2026-07-05T05:00:00Z', null], ['2026-07-05T05:00:00+00:00', null], ['2026-07-05T05:00:00Z', 'Not/AZone'],
  ['', null], [null, null], [undefined, null], ['TBA', null], ['07/04/2026 10:00 PM', null], ['2026-13-40T10:00:00', null],
];

let failed = 0;
const fail = (msg: string) => { failed++; console.error('FAIL', msg); };

for (const [raw, tz, start, day] of CASES) {
  const got = venueTime(raw, tz);
  if (!got || got.start !== start || got.day !== day) fail(`${raw} (${tz}): got ${JSON.stringify(got)}, want ${start} / ${day}`);
  else if (got.start.slice(0, 10) !== got.day) fail(`${raw}: start and day disagree`);
  if (venueEnd(raw, tz) !== start) fail(`${raw}: venueEnd`);
}
for (const [raw, tz] of REFUSED) {
  if (venueTime(raw, tz) !== null) fail(`${String(raw)} (${tz}) should be refused`);
}
if (eventDay({ event_date: '2027-01-09', event_start: '2027-01-10T03:00:00+00:00' }) !== '2027-01-09') fail('eventDay prefers event_date');
if (eventDay({ event_date: null, event_start: '2027-01-09T19:00:00+00:00' }) !== '2027-01-09') fail('eventDay fallback');
if (eventDay(null) !== '') fail('eventDay null');

if (failed) process.exit(1);
console.log(`eventTime: ${CASES.length} conversions and ${REFUSED.length} refusals OK`);
