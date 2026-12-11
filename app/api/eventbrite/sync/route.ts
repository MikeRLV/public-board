import { NextRequest, NextResponse } from 'next/server';
import { guardSync } from '@/lib/syncGuard';
import { scraperHeaders } from '@/lib/serverAuth';
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

// Fetch with one retry on 502 (cloudflared burst saturation).
// Random jitter spreads simultaneous retries when all months fire at once.
async function fetchWithRetry(url: string, options: RequestInit): Promise<Response> {
  const res = await fetch(url, options);
  if (res.status === 502) {
    const jitter = 1000 + Math.random() * 2000; // 1–3 s
    await new Promise(r => setTimeout(r, jitter));
    return fetch(url, options);
  }
  return res;
}

export async function POST(request: NextRequest) {
  try {
    const { citySlug, month } = await request.json();

    if (!citySlug || !month) {
      return NextResponse.json({ error: 'citySlug and month required' }, { status: 400 });
    }

    // Shape checks + shared throttle (see lib/syncGuard.ts).
    const blocked = await guardSync('eventbrite', citySlug, month);
    if (blocked) return blocked;

    console.log(`[EB] Triggering scrape: ${citySlug} ${month}`);

    // The Python scraper runs the full Eventbrite scrape + Supabase upsert as a
    // background asyncio task.  It returns {"status":"started"} in < 1 second so
    // the Cloudflare tunnel never hits its 30-second origin-response timeout.
    const scraperBase = process.env.DICE_SCRAPER_URL ?? 'http://localhost:8081';
    const scrapeRes = await fetchWithRetry(`${scraperBase}/scrape-eventbrite`, {
      method: 'POST',
      headers: scraperHeaders(),
      body: JSON.stringify({ city: citySlug.replace(/-/g, ' '), month }),
    });

    if (!scrapeRes.ok) {
      console.error(`[EB] Scraper HTTP error: ${scrapeRes.status}`);
      return NextResponse.json({ status: 'scrape_error', code: scrapeRes.status });
    }

    const scrapeData = await scrapeRes.json();
    console.log(`[EB] Scraper response: ${JSON.stringify(scrapeData)}`);

    // Happy-path: scraper acknowledged the job
    if (scrapeData.status === 'started' || scrapeData.status === 'already_running') {
      return NextResponse.json({ status: 'syncing', citySlug, month });
    }

    // Error responses from the scraper
    if (scrapeData.status === 'error') {
      if (scrapeData.message?.includes('Could not resolve Eventbrite place ID')) {
        return NextResponse.json({ status: 'not_applicable', citySlug });
      }
      return NextResponse.json({ status: 'scrape_error', message: scrapeData.message });
    }

    // Fallback (should not normally be reached)
    return NextResponse.json({ status: scrapeData.status ?? 'unknown', citySlug, month });

  } catch (err: any) {
    console.error('[EB] Sync error:', err.message, err.stack);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
