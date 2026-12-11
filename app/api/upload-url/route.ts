import { NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'crypto';
import { supabaseServer } from '@/lib/supabaseServer';
import { networkId } from '@/lib/serverAuth';

// Step 1 of posting a flyer: hand the browser a one-time upload slot for its image.
// The browser can no longer upload to storage on its own, so uploads are rate limited
// here. The bucket itself still enforces 5 MB and JPG/PNG/WebP.
const LOCAL = /^[a-z0-9][a-z0-9+-]{0,49}$/;
const EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp']);
const MAX_UPLOADS = 8;          // per network ...
const WINDOW_SECONDS = 3600;    // ... per hour

export async function POST(request: NextRequest) {
  let body: any;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'invalid request' }, { status: 400 });
  }

  const local = typeof body?.local === 'string' ? body.local.trim().toLowerCase() : '';
  const ext = typeof body?.ext === 'string' ? body.ext.trim().toLowerCase() : '';
  if (!LOCAL.test(local) || !EXTENSIONS.has(ext)) {
    return NextResponse.json({ error: 'The flyer must be a JPG, PNG or WebP image.' }, { status: 400 });
  }

  const { data: allowed, error: limitError } = await supabaseServer.rpc('hit_rate_limit', {
    p_bucket: `upload:${networkId(request)}`,
    p_limit: MAX_UPLOADS,
    p_window_seconds: WINDOW_SECONDS,
  });
  if (!limitError && allowed === false) {
    return NextResponse.json({ error: 'Too many uploads. Try again in an hour.' }, { status: 429 });
  }

  const path = `${local}/${randomUUID()}.${ext}`;
  const { data, error } = await supabaseServer.storage.from('flyers').createSignedUploadUrl(path);
  if (error || !data) {
    return NextResponse.json({ error: 'Could not start the upload.' }, { status: 500 });
  }
  return NextResponse.json({ path, token: data.token });
}
