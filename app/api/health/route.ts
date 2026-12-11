import { NextResponse } from 'next/server';

// Tells whether the server has the Supabase secret key configured — a yes/no only,
// never the key itself. Used to confirm the Vercel environment before tightening the
// database rules (sql/lockdown_public_writes.sql, Part B).
export const dynamic = 'force-dynamic';

export async function GET() {
  const key = process.env.SUPABASE_SECRET_KEY ?? '';
  return NextResponse.json({ secretKeyConfigured: key.startsWith('sb_secret_') });
}
