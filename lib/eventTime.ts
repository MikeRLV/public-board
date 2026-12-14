// The one place the site reads or writes an event's day and start time.
//
// Rule (decided with the owner, 2026-12-13): an event keeps the VENUE'S OWN CLOCK TIME.
//
//   event_start  the venue's clock time. The database column carries a zone label and we
//                always write "+00:00" there; the label means nothing, the clock time is
//                what the door says.
//   event_date   the date part of that same clock time.
//
// The two always agree, and the database refuses a row where they do not. Pages show both
// exactly as stored and NEVER convert them: no `new Date(event_start)`, no dayjs on
// event_start. That is what stops a visitor's own time zone from moving a show to another
// day. The scrapers follow the same rule in scrapers/timeutil.py; keep the two in step.

export type VenueTime = {
  start: string; // "2027-01-09T19:00:00+00:00"  -> flyers.event_start
  day: string;   // "2027-01-09"                 -> flyers.event_date
};

const ISO =
  /^\s*(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?)?\s*(Z|z|[+-]\d{2}(?::?\d{2})?)?\s*$/;

const pad = (n: number, width = 2) => String(n).padStart(width, '0');

function formatterFor(tz: string): Intl.DateTimeFormat | null {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: tz, hourCycle: 'h23',
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
    });
  } catch {
    return null; // not a zone name this runtime knows
  }
}

/**
 * Source start time -> the venue's clock time and day.
 *
 *   "2027-01-09"                 date only                -> midnight that day
 *   "2027-01-09T19:00:00"        plain clock time         -> kept as it is
 *   "2027-01-09T19:00:00-08:00"  clock time + its offset  -> clock time kept, offset dropped
 *                                                            (converted if a zone is given)
 *   "2027-01-10T03:00:00Z"       a moment in UTC          -> converted to the venue's zone;
 *                                                            with no zone the value is REFUSED
 *
 * Returns null when the value cannot be read, or when it is a UTC moment and the venue's
 * zone is not known: a guessed day is worse than a skipped row.
 */
export function venueTime(raw: unknown, tz?: string | null): VenueTime | null {
  if (typeof raw !== 'string') return null;
  const m = ISO.exec(raw);
  if (!m) return null;
  let [year, month, day, hour, minute, second] = [m[1], m[2], m[3], m[4] ?? '0', m[5] ?? '0', m[6] ?? '0'].map(Number);
  const zone = m[7];

  // Reject impossible dates such as 2026-13-40 (Date.UTC would quietly roll them over).
  const check = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  if (
    check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day ||
    check.getUTCHours() !== hour || check.getUTCMinutes() !== minute
  ) return null;

  if (zone && m[4] !== undefined) {
    let offsetMinutes = 0;
    if (zone !== 'Z' && zone !== 'z') {
      const digits = zone.slice(1).replace(':', '');
      offsetMinutes = (zone[0] === '-' ? -1 : 1) * (Number(digits.slice(0, 2)) * 60 + Number(digits.slice(2, 4) || 0));
    }
    const fmt = tz ? formatterFor(tz) : null;
    if (fmt) {
      const moment = new Date(check.getTime() - offsetMinutes * 60_000);
      const p: Record<string, number> = {};
      for (const part of fmt.formatToParts(moment)) if (part.type !== 'literal') p[part.type] = Number(part.value);
      [year, month, day, hour, minute, second] = [p.year, p.month, p.day, p.hour, p.minute, p.second];
    } else if (offsetMinutes === 0) {
      return null; // a UTC moment and no idea where the venue is
    }
    // else: the offset is the venue's own, so the clock time already is the venue's.
  }

  const dayStr = `${pad(year, 4)}-${pad(month)}-${pad(day)}`;
  return { start: `${dayStr}T${pad(hour)}:${pad(minute)}:${pad(second)}+00:00`, day: dayStr };
}

/** Same rule for an end time. Returns the string for flyers.event_end, or null. */
export function venueEnd(raw: unknown, tz?: string | null): string | null {
  return venueTime(raw, tz)?.start ?? null;
}

/**
 * The calendar day an event belongs to: its stored date, as stored. The fallback reads
 * the date characters of event_start, which under the rule above are the same day.
 */
export function eventDay(e: { event_date?: string | null; event_start?: string | null } | null | undefined): string {
  if (!e) return '';
  if (typeof e.event_date === 'string' && e.event_date) return e.event_date.slice(0, 10);
  return typeof e.event_start === 'string' ? e.event_start.slice(0, 10) : '';
}
