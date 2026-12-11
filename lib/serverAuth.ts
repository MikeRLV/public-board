import { createHash, createHmac } from 'crypto';
import type { NextRequest } from 'next/server';

// Server-only helpers. Both derive values from SUPABASE_SECRET_KEY, which exists only
// on the server (Vercel) and in the scraper stack (C:\path\.env SUPABASE_KEY), so no
// extra secret has to be configured anywhere. The key itself is never sent.
const secret = process.env.SUPABASE_SECRET_KEY ?? '';

// Headers for calls from Vercel to the scraper router (through the Cloudflare tunnel).
// The router computes the same hash from its own copy of the key and rejects any
// request without it, so only this site can trigger scrapes.
export function scraperHeaders(): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (secret) {
    headers['x-blocal-auth'] = createHash('sha256').update(`blocal-router:${secret}`).digest('hex');
  }
  return headers;
}

// A stable, anonymous id for the visitor's network, used as the voter id: one vote per
// tag per event per network, however many browser ids someone invents. It is a keyed
// hash of the IP address, so the address itself is never stored.
export function networkId(request: NextRequest): string {
  const forwarded = request.headers.get('x-forwarded-for') ?? '';
  const ip = (request.headers.get('x-real-ip') ?? forwarded.split(',')[0] ?? '').trim() || 'unknown';
  const digest = createHmac('sha256', secret || 'local-dev-only').update(ip).digest('hex');
  return `net:${digest.slice(0, 32)}`;
}
