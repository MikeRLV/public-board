import { createClient } from '@supabase/supabase-js';

// Server-only Supabase client for the API routes that import events (Ticketmaster,
// Bandsintown). It uses the SECRET key, which bypasses row-level security, so the
// public key shipped to browsers no longer needs permission to rewrite events.
//
// SUPABASE_SECRET_KEY must be set in Vercel (and never prefixed NEXT_PUBLIC_, so it
// is never sent to the browser). Until it is set this falls back to the public key,
// which keeps working only while the old open database rules are still in place.
//
// Do NOT use this client in a route that accepts unauthenticated input and writes it
// straight to the database.
export const supabaseServer = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SECRET_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  { auth: { persistSession: false, autoRefreshToken: false } }
);
