import { NextRequest, NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabaseServer';
import { networkId } from '@/lib/serverAuth';

// "Add to other LoCAL": appends one LoCAL to an event. Goes through the server so it
// can be rate limited per network; the browser can no longer call the database
// function directly, which would let one person re-file thousands of events.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LOCAL = /^[a-z0-9][a-z0-9+-]{0,49}$/;
const MAX_ADDS = 20;           // per network ...
const WINDOW_SECONDS = 600;    // ... per 10 minutes

export async function POST(request: NextRequest) {
  let body: any;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'invalid request' }, { status: 400 });
  }

  const flyerId = typeof body?.flyerId === 'string' ? body.flyerId : '';
  const local = typeof body?.local === 'string' ? body.local.trim().toLowerCase() : '';
  if (!UUID.test(flyerId) || !LOCAL.test(local)) {
    return NextResponse.json({ error: 'Invalid LoCAL name.' }, { status: 400 });
  }

  const { data: allowed, error: limitError } = await supabaseServer.rpc('hit_rate_limit', {
    p_bucket: `local:${networkId(request)}`,
    p_limit: MAX_ADDS,
    p_window_seconds: WINDOW_SECONDS,
  });
  if (!limitError && allowed === false) {
    return NextResponse.json({ error: 'Too many changes. Try again in a few minutes.' }, { status: 429 });
  }

  const { error } = await supabaseServer.rpc('add_flyer_local', {
    target_flyer_id: flyerId,
    local_slug: local,
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}
