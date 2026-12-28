-- SmartNet AI — Supabase schema
-- ------------------------------------------------------------
-- Run this once in your Supabase project's SQL Editor
-- (left sidebar -> SQL Editor -> New query -> paste -> Run).
--
-- Two tables, both protected by Row Level Security so an account can only
-- ever read or write its own rows — auth.uid() is set by Supabase Auth
-- from the signed-in user's session, it's not something the client sends.
-- ------------------------------------------------------------

-- Saved speed-test history, per account.
create table if not exists public.speed_tests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  download_mbps double precision not null,
  upload_mbps double precision,
  upload_measured boolean not null default false,
  latency_ms double precision,
  jitter_ms double precision
);

alter table public.speed_tests enable row level security;

create policy "select own speed tests"
  on public.speed_tests for select
  using (auth.uid() = user_id);

create policy "insert own speed tests"
  on public.speed_tests for insert
  with check (auth.uid() = user_id);

-- Per-account preferences (currently: the default gateway IP for the
-- reachability check on the Network Health page).
create table if not exists public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  gateway_ip text not null default '192.168.1.1',
  updated_at timestamptz not null default now()
);

alter table public.user_settings enable row level security;

create policy "select own settings"
  on public.user_settings for select
  using (auth.uid() = user_id);

create policy "insert own settings"
  on public.user_settings for insert
  with check (auth.uid() = user_id);

create policy "update own settings"
  on public.user_settings for update
  using (auth.uid() = user_id);
