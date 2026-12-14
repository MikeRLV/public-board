import { NextRequest, NextResponse } from 'next/server';
import { guardSync } from '@/lib/syncGuard';
import { scraperHeaders } from '@/lib/serverAuth';

async function fetchWithRetry(url: string, options: RequestInit): Promise<Response> {
  const response = await fetch(url, options);
  if (response.status === 502) {
    await new Promise(resolve => setTimeout(resolve, 1000 + Math.random() * 2000));
    return fetch(url, options);
  }
  return response;
}

export async function POST(request: NextRequest) {
  try {
    const { citySlug, month } = await request.json();
    if (!citySlug || !month) {
      return NextResponse.json({ error: 'citySlug and month required' }, { status: 400 });
    }

    const blocked = await guardSync('ticketleap', citySlug, month);
    if (blocked) return blocked;

    const scraperBase = process.env.DICE_SCRAPER_URL ?? 'http://localhost:8081';
    const response = await fetchWithRetry(`${scraperBase}/scrape-ticketleap`, {
      method: 'POST',
      headers: scraperHeaders(),
      body: JSON.stringify({ city: citySlug.replace(/-/g, ' '), month }),
    });
    if (!response.ok) {
      return NextResponse.json({ status: 'scrape_error', code: response.status });
    }
    const data = await response.json();
    if (data.status === 'started' || data.status === 'already_running') {
      return NextResponse.json({ status: 'syncing', citySlug, month });
    }
    if (data.status === 'error') {
      return NextResponse.json({ status: 'scrape_error', message: data.message });
    }
    return NextResponse.json({ status: data.status ?? 'unknown', citySlug, month });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('[TICKETLEAP] Sync error:', message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
