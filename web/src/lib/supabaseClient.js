/**
 * SmartNet AI — Supabase client
 * ------------------------------------------------------------
 * Reads the project URL + public anon key from Vite env vars (VITE_ prefix
 * required so Vite exposes them to the browser). These are safe to ship to
 * the browser — Supabase's Row Level Security policies (see schema.sql) are
 * what actually keep each account's data private, not secrecy of this key.
 *
 * If no project is configured yet, `supabase` is null and `supabaseConfigured`
 * is false — the app shows setup instructions instead of crashing.
 * ------------------------------------------------------------
 */
import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const supabaseConfigured = Boolean(url && anonKey);

export const supabase = supabaseConfigured ? createClient(url, anonKey) : null;
