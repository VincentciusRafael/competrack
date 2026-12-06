-- =====================================================
-- SCHEMA TIMELINE LOMBA  (jalankan di Supabase > SQL Editor)
-- =====================================================

-- 1. PROFIL USER (role: 'user' atau 'admin')
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  role text not null default 'user' check (role in ('user','admin')),
  created_at timestamptz default now()
);

-- Otomatis buat profil saat user mendaftar
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email,'@',1)));
  return new;
end; $$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- Fungsi cek admin
create or replace function public.is_admin()
returns boolean language sql security definer stable set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

-- 2. LOMBA
create table public.competitions (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  level text not null default 'nasional' check (level in ('lokal','regional','nasional','internasional')),
  organizer text,
  category text,
  theme text,
  summary text,
  description text,
  requirements text,
  registration_deadline date,
  submission_deadline date,
  link text,
  created_at timestamptz default now()
);

-- 3. TAHAPAN LOMBA (penyisihan, semifinal, final, dst)
create table public.competition_stages (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references public.competitions(id) on delete cascade,
  name text not null,
  stage_date date,
  position int not null default 0
);

-- 4. TIM & ANGGOTA
create table public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz default now()
);

create table public.team_members (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  name text not null,
  role text
);

-- 5. KEIKUTSERTAAN TIM DI LOMBA (sudah diikuti atau belum)
create table public.participations (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  competition_id uuid not null references public.competitions(id) on delete cascade,
  status text not null default 'terdaftar' check (status in ('terdaftar','gugur','juara')),
  current_stage_id uuid references public.competition_stages(id) on delete set null,
  created_at timestamptz default now(),
  unique (team_id, competition_id)
);

-- 6. EVENT TIMELINE OTOMATIS (dibuat saat tim lolos ke tahap berikutnya)
create table public.timeline_events (
  id uuid primary key default gen_random_uuid(),
  participation_id uuid not null references public.participations(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  competition_id uuid not null references public.competitions(id) on delete cascade,
  stage_id uuid references public.competition_stages(id) on delete cascade,
  title text not null,
  event_date date,
  created_at timestamptz default now()
);

-- 7. KEAMANAN (RLS): semua user login boleh baca, hanya admin boleh ubah
do $$
declare t text;
begin
  foreach t in array array['competitions','competition_stages','teams','team_members','participations','timeline_events']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "baca_semua" on public.%I for select to authenticated using (true)', t);
    execute format('create policy "admin_tulis" on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t);
  end loop;
end $$;

alter table public.profiles enable row level security;
create policy "baca_profil_sendiri" on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_admin());
create policy "admin_ubah_profil" on public.profiles for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- 8. JADIKAN AKUN KAMU ADMIN (daftar dulu lewat web, lalu jalankan ini)
-- update public.profiles set role = 'admin' where email = 'emailkamu@gmail.com';
