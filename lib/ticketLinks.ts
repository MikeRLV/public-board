// Ticket links come only from the importers (the database no longer lets visitors set
// one), but the page still tells people where a link goes before they click:
//   - a link on a known ticket seller shows as "GET TICKETS -> dice.fm";
//   - any other site (usually a venue's own page) shows as a plainer "EVENT LINK"
//     with its domain, so it is obvious it is not one of the big sellers;
//   - anything that is not a normal http(s) link is not shown at all.
const KNOWN_SELLERS = [
  'dice.fm', 'ticketmaster.com', 'livenation.com', 'ticketweb.com', 'universe.com',
  'eventbrite.com', 'bandsintown.com', 'punchup.live', 'gametime.co', 'tickettailor.com',
  'axs.com', 'etix.com', 'seetickets.us', 'tixr.com', 'stubhub.com', 'prekindle.com',
  'humanitix.com',
];

export type LinkInfo = { href: string; host: string; known: boolean };

export function linkInfo(url: string | null | undefined): LinkInfo | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    const host = u.hostname.toLowerCase().replace(/^www\./, '');
    const known = KNOWN_SELLERS.some((s) => host === s || host.endsWith(`.${s}`));
    return { href: u.toString(), host, known };
  } catch {
    return null;
  }
}
