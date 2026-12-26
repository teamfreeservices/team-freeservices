-- Supabase setup for the tool hub cloud sync.
-- Run this in the Supabase dashboard: SQL Editor -> New query -> Run.

-- One row per user. `data` holds categories, tools, favorites and visit counts.
create table if not exists public.user_settings (
  id uuid primary key references auth.users (id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.user_settings enable row level security;

-- Each user can read, add, change and delete only their own row.
drop policy if exists "user_settings_select_own" on public.user_settings;
create policy "user_settings_select_own"
  on public.user_settings for select
  using (auth.uid() = id);

drop policy if exists "user_settings_insert_own" on public.user_settings;
create policy "user_settings_insert_own"
  on public.user_settings for insert
  with check (auth.uid() = id);

drop policy if exists "user_settings_update_own" on public.user_settings;
create policy "user_settings_update_own"
  on public.user_settings for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

drop policy if exists "user_settings_delete_own" on public.user_settings;
create policy "user_settings_delete_own"
  on public.user_settings for delete
  using (auth.uid() = id);

-- SnapNote: per-user notes, synced straight from the browser.
create table if not exists public.snapnote_notes (
  id text not null,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null default '',
  body text not null default '',
  updated_at bigint not null,
  deleted boolean not null default false,
  primary key (user_id, id)
);
alter table public.snapnote_notes enable row level security;
create policy snapnote_notes_select_own on public.snapnote_notes for select using (auth.uid() = user_id);
create policy snapnote_notes_insert_own on public.snapnote_notes for insert with check (auth.uid() = user_id);
create policy snapnote_notes_update_own on public.snapnote_notes for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy snapnote_notes_delete_own on public.snapnote_notes for delete using (auth.uid() = user_id);

-- TimeGrid: one synced document per user (timer settings, tasks, stats).
create table if not exists public.timegrid_state (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at bigint not null default 0
);
alter table public.timegrid_state enable row level security;
create policy timegrid_state_select_own on public.timegrid_state for select using (auth.uid() = user_id);
create policy timegrid_state_insert_own on public.timegrid_state for insert with check (auth.uid() = user_id);
create policy timegrid_state_update_own on public.timegrid_state for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy timegrid_state_delete_own on public.timegrid_state for delete using (auth.uid() = user_id);
