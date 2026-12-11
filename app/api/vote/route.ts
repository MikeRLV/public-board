import { NextRequest, NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabaseServer';
import { networkId } from '@/lib/serverAuth';

// All tag votes (including "Report Spam" and "add tag") come through here.
// The browser no longer calls the vote function directly, so:
//   - the voter id is the visitor's network (see networkId), not an id the browser
//     makes up, which stops one person casting unlimited votes;
//   - votes are rate limited per network.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_VOTES = 60;          // per network ...
const WINDOW_SECONDS = 600;    // ... per 10 minutes
const MAX_SIBLINGS = 50;

export async function POST(request: NextRequest) {
  let body: any;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'invalid request' }, { status: 400 });
  }

  const flyerId = typeof body?.flyerId === 'string' ? body.flyerId : '';
  const tag = typeof body?.tag === 'string' ? body.tag.trim() : '';
  const vote = body?.vote === 1 ? 1 : body?.vote === -1 ? -1 : 0;
  const siblings = body?.siblings === true;

  if (!UUID.test(flyerId) || !tag || tag.length > 60 || /[\u0000-\u001f]/.test(tag) || vote === 0) {
    return NextResponse.json({ error: 'invalid vote' }, { status: 400 });
  }

  const voter = networkId(request);

  const { data: allowed, error: limitError } = await supabaseServer.rpc('hit_rate_limit', {
    p_bucket: `vote:${voter}`,
    p_limit: MAX_VOTES,
    p_window_seconds: WINDOW_SECONDS,
  });
  if (!limitError && allowed === false) {
    return NextResponse.json({ error: 'Too many votes. Try again in a few minutes.' }, { status: 429 });
  }

  // "Add tag" applies to every listing of the same show (same title).
  let targets: string[] = [flyerId];
  if (siblings) {
    const { data: me } = await supabaseServer.from('flyers').select('title').eq('id', flyerId).maybeSingle();
    if (me?.title) {
      const { data: same } = await supabaseServer.from('flyers').select('id').eq('title', me.title).limit(MAX_SIBLINGS);
      if (same?.length) targets = Array.from(new Set([flyerId, ...same.map((r: any) => r.id as string)]));
    }
  }

  const results = await Promise.all(
    targets.map((id) =>
      supabaseServer.rpc('vote_on_tag', {
        target_flyer_id: id,
        target_tag_name: tag,
        vote_val: vote,
        voter_id: voter,
      })
    )
  );

  const errors = results.filter((r) => r.error);
  if (errors.length === results.length) {
    return NextResponse.json({ error: errors[0].error?.message ?? 'vote failed' }, { status: 400 });
  }
  return NextResponse.json({ ok: true, applied: results.length - errors.length });
}
