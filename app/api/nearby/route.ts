import { NextRequest, NextResponse } from 'next/server';
import { nearestCity } from '@/lib/cities';

// Suggests a LoCAL near the visitor, for the "near you" prompt shown to new visitors.
//
// The location comes from the approximate, IP-based geo headers Vercel adds to every
// request (city-level, no permission prompt, no third-party lookup). Nothing is stored
// or logged, and the response is never cached.
//
//   1. If a covered city is within NEARBY_MILES, suggest it (it already has events).
//   2. Otherwise, for US visitors, suggest their own city: the importers can look up
//      any US city, so its calendar fills in on first visit.
//   3. Otherwise suggest nothing.
export const dynamic = 'force-dynamic';

const NEARBY_MILES = 75;

const slugify = (text: string) =>
  text.toLowerCase().trim().replace(/[\s_]+/g, '-').replace(/[^\w-+]+/g, '').replace(/--+/g, '-').replace(/^-+|-+$/g, '');

const decode = (v: string | null) => {
  if (!v) return '';
  try {
    return decodeURIComponent(v);
  } catch {
    return v;
  }
};

export async function GET(request: NextRequest) {
  const h = request.headers;
  let lat = parseFloat(h.get('x-vercel-ip-latitude') ?? '');
  let lon = parseFloat(h.get('x-vercel-ip-longitude') ?? '');
  let city = decode(h.get('x-vercel-ip-city'));
  let country = (h.get('x-vercel-ip-country') ?? '').toUpperCase();

  // Local development has no geo headers; allow ?lat=&lon=&city=&country= for testing.
  if (process.env.NODE_ENV !== 'production') {
    const q = request.nextUrl.searchParams;
    if (q.get('lat') && q.get('lon')) {
      lat = parseFloat(q.get('lat')!);
      lon = parseFloat(q.get('lon')!);
    }
    city = q.get('city') ?? city;
    country = (q.get('country') ?? country).toUpperCase();
  }

  let suggestion: { slug: string; name: string; kind: 'covered' | 'own-city'; miles?: number } | null = null;

  if (Number.isFinite(lat) && Number.isFinite(lon)) {
    const near = nearestCity(lat, lon, NEARBY_MILES);
    if (near) {
      suggestion = { slug: slugify(near.city.name), name: near.city.name, kind: 'covered', miles: Math.round(near.miles) };
    }
  }
  if (!suggestion && country === 'US' && city) {
    const slug = slugify(city);
    if (/^[a-z0-9][a-z0-9+-]{0,49}$/.test(slug)) {
      suggestion = { slug, name: city, kind: 'own-city' };
    }
  }

  return NextResponse.json({ suggestion }, { headers: { 'Cache-Control': 'private, no-store' } });
}
