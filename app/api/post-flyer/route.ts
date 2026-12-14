import { NextRequest, NextResponse } from 'next/server';
import dayjs from 'dayjs';
import { venueTime } from '@/lib/eventTime';
import { supabaseServer } from '@/lib/supabaseServer';
import { networkId } from '@/lib/serverAuth';
import { BANNED_WORDS_SET } from '@/lib/bannedWords';

// Step 2 of posting a flyer: create the event. The browser can no longer insert into
// the database itself, so every post is validated and rate limited here.
//   - A post whose title (ignoring case and spacing) and date match an existing event
//     adds its LoCALs and tags to that event instead of creating a second one.
//   - Tags are recorded with the visitor's network as the voter, like any other vote.
const LOCAL = /^[a-z0-9][a-z0-9+-]{0,49}$/;
const IMAGE_PATH = /^[a-z0-9][a-z0-9+-]{0,49}\/[0-9a-f-]{36}\.(jpg|jpeg|png|webp)$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_POSTS_PER_HOUR = 6;
const MAX_POSTS_PER_DAY = 25;

const slugify = (text: string) =>
  text.toLowerCase().trim().replace(/[\s_]+/g, '-').replace(/[^\w-+]+/g, '').replace(/--+/g, '-').replace(/^-+|-+$/g, '');
const normTitle = (t: string) => t.trim().replace(/\s+/g, ' ').toLowerCase();
const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const bad = (message: string, status = 400) => NextResponse.json({ error: message }, { status });

export async function POST(request: NextRequest) {
  let body: any;
  try {
    body = await request.json();
  } catch {
    return bad('invalid request');
  }

  const title = text(body?.title).replace(/\s+/g, ' ');
  const place = text(body?.place);
  const price = text(body?.price);
  const description = typeof body?.description === 'string' ? body.description : '';
  const date = text(body?.date);
  const imagePath = text(body?.imagePath);
  const locals: string[] = Array.from(new Set(
    (Array.isArray(body?.locals) ? body.locals : []).map((l: unknown) => slugify(String(l ?? ''))).filter(Boolean)
  ));
  const tags: string[] = Array.from(new Set(
    (Array.isArray(body?.tags) ? body.tags : []).map((t: unknown) => slugify(String(t ?? ''))).filter(Boolean)
  ));

  if (title.length < 1 || title.length > 200) return bad('The title must be 1 to 200 characters.');
  if (place.length < 1 || place.length > 200) return bad('The place must be 1 to 200 characters.');
  if (price.length > 60) return bad('The price is too long.');
  if (description.length > 5000) return bad('The description is too long.');
  if (locals.length < 1 || locals.length > 10 || locals.some((l) => !LOCAL.test(l) || BANNED_WORDS_SET.has(l))) {
    return bad('Prohibited or empty LoCAL name.');
  }
  if (tags.length > 15 || tags.some((t) => t.length > 60)) return bad('Too many tags.');
  if (!IMAGE_PATH.test(imagePath)) return bad('A flyer image is required.');
  if (!DATE.test(date) || !dayjs(date).isValid()) return bad('Invalid date.');
  const daysAway = dayjs(date).diff(dayjs().startOf('day'), 'day');
  if (daysAway < -1 || daysAway > 730) return bad('The date must be within the next two years.');

  const voter = networkId(request);
  for (const [bucket, limit, seconds, wait] of [
    [`post:${voter}`, MAX_POSTS_PER_HOUR, 3600, 'an hour'],
    [`postday:${voter}`, MAX_POSTS_PER_DAY, 86400, 'a day'],
  ] as const) {
    const { data: allowed, error } = await supabaseServer.rpc('hit_rate_limit', {
      p_bucket: bucket, p_limit: limit, p_window_seconds: seconds,
    });
    if (!error && allowed === false) return bad(`Too many posts. Try again in ${wait}.`, 429);
  }

  const findExisting = async () => {
    const { data } = await supabaseServer.from('flyers').select('id, title, city_slug').eq('event_date', date);
    return (data ?? []).find((e: any) => normTitle(e.title ?? '') === normTitle(title)) as
      | { id: string; city_slug: string[] | null }
      | undefined;
  };
  const mergeInto = async (existing: { id: string; city_slug: string[] | null }) => {
    const current = Array.isArray(existing.city_slug) ? existing.city_slug : [];
    for (const local of locals.filter((l) => !current.includes(l))) {
      await supabaseServer.rpc('add_flyer_local', { target_flyer_id: existing.id, local_slug: local });
    }
    // The existing event keeps its own image; drop the one just uploaded.
    await supabaseServer.storage.from('flyers').remove([imagePath]);
    return existing.id;
  };

  let flyerId: string;
  let wasDuplicate = false;

  const existing = await findExisting();
  if (existing) {
    flyerId = await mergeInto(existing);
    wasDuplicate = true;
  } else {
    const imageUrl = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/flyers/${imagePath}`;
    const { data: inserted, error: insertError } = await supabaseServer
      .from('flyers')
      .insert({
        city_slug: locals,
        town_name: locals[0],
        title,
        location_name: place,
        price,
        description,
        image_url: imageUrl,
        // A posted flyer has a day but no time; noon keeps it mid-list for its day.
        event_date: venueTime(`${date}T12:00:00`)!.day,
        event_start: venueTime(`${date}T12:00:00`)!.start,
        source: 'user',
      })
      .select('id')
      .single();

    if (insertError || !inserted) {
      // 23505 = someone posted the same title + date a moment ago.
      const raced = insertError?.code === '23505' ? await findExisting() : undefined;
      if (!raced) return bad(insertError?.message ?? 'Could not post the flyer.', 500);
      flyerId = await mergeInto(raced);
      wasDuplicate = true;
    } else {
      flyerId = inserted.id;
    }
  }

  await Promise.allSettled(
    tags.map((tag) =>
      supabaseServer.rpc('vote_on_tag', {
        target_flyer_id: flyerId,
        target_tag_name: tag,
        vote_val: 1,
        voter_id: voter,
      })
    )
  );

  return NextResponse.json({ ok: true, id: flyerId, wasDuplicate });
}
