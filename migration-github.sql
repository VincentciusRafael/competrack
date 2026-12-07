-- Jalankan sekali di Supabase: SQL Editor -> New query -> Run
-- Menambah kolom tautan repo GitHub pada tabel lomba.
alter table public.competitions
  add column if not exists repo_url text;
