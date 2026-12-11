// Indie / local events come first. Events from the big ticket marketplaces still
// show, but sort to the bottom of each day (calendar cell preview and the day pop-up).
//
// An event counts as "marketplace" if it was imported from one of these sources, or
// if its ticket link points at one of their sites (covers events that reach us through
// another source, e.g. a local listing that sells through AXS).
const MARKETPLACE_SOURCES = new Set(['ticketmaster', 'stubhub', 'axs', 'eventbrite']);
const MARKETPLACE_TICKET_HOSTS = ['ticketmaster.com', 'stubhub.com', 'axs.com'];
// Eventbrite uses a different domain per country (eventbrite.com, .co.uk, .ca, .com.au, ...).
const EVENTBRITE_HOST = /(^|\.)eventbrite\.[a-z.]{2,6}$/;

export function isMarketplaceEvent(e: { source?: string | null; ticket_url?: string | null }): boolean {
  if (e.source && MARKETPLACE_SOURCES.has(e.source.toLowerCase())) return true;
  if (!e.ticket_url) return false;
  try {
    const host = new URL(e.ticket_url).hostname.toLowerCase();
    return (
      MARKETPLACE_TICKET_HOSTS.some((h) => host === h || host.endsWith(`.${h}`)) ||
      EVENTBRITE_HOST.test(host)
    );
  } catch {
    return false;
  }
}
