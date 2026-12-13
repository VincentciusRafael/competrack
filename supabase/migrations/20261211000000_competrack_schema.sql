-- =====================================================================
-- CompeTrack · Supabase schema
--   * relational model (competitions, rounds, members, registrations,
--     per-round qualification results + history, notifications)
--   * Row Level Security: the public may READ competitions/rounds;
--     everything else (and every write) is admin-only
--   * progression engine (qualify -> next round unlocks, not qualified -> stops)
--   * deadline reminder engine (H-14 / H-7 / H-3 / H-1 + "no members") run by pg_cron
-- Run order: this file first, then 20261211000100_competrack_seed_existing_data.sql
-- =====================================================================

-- ---------------------------------------------------------------------
-- Admin identity (exactly ONE admin role / ONE admin account)
-- The account itself lives in Supabase Auth (bcrypt-hashed password);
-- scripts/create-admin.mjs creates it and registers it here.
-- ---------------------------------------------------------------------
create table public.admin_users (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  singleton  boolean not null default true unique check (singleton),   -- at most one row, ever
  created_at timestamptz not null default now()
);

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admin_users a where a.user_id = auth.uid());
$$;

-- "today" for reminder maths. Deadlines are calendar dates, so we pin the
-- business time zone (Asia/Jakarta). The GUC lets automated tests fake the clock.
create or replace function public.app_today()
returns date language sql stable set search_path = public as $$
  select coalesce(nullif(current_setting('competrack.today', true), '')::date,
                  (now() at time zone 'Asia/Jakarta')::date);
$$;

create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;

-- ---------------------------------------------------------------------
-- Members
-- ---------------------------------------------------------------------
create table public.members (
  id          uuid primary key default gen_random_uuid(),
  full_name   text not null check (length(btrim(full_name)) > 0),
  email       text,
  phone       text,
  institution text,
  student_id  text,
  notes       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create unique index members_email_unique on public.members (lower(email)) where email is not null;
create index members_name_idx on public.members (lower(full_name));
create trigger members_updated before update on public.members for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- Competitions, links, rounds, round checklist
-- ---------------------------------------------------------------------
create table public.competitions (
  id                    uuid primary key default gen_random_uuid(),
  title                 text not null check (length(btrim(title)) > 0),
  organizer             text not null default '',
  category              text not null default '',
  level                 text check (level in ('regional', 'national', 'international')),
  description           text not null default '',
  ratio                 text not null default '3:4' check (ratio in ('1:1', '3:4', '4:3')),
  registration_deadline date not null,
  poster_url            text check (poster_url is null or poster_url ~* '^https?://'),
  poster_lines          text[] not null default '{}',
  poster_color_a        text not null default '#4b0f8a' check (poster_color_a ~ '^#[0-9a-fA-F]{6}$'),
  poster_color_b        text not null default '#260849' check (poster_color_b ~ '^#[0-9a-fA-F]{6}$'),
  poster_tag            text not null default '',
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);
create index competitions_deadline_idx on public.competitions (registration_deadline);
create trigger competitions_updated before update on public.competitions for each row execute function public.set_updated_at();

create table public.competition_links (
  id             uuid primary key default gen_random_uuid(),
  competition_id uuid not null references public.competitions (id) on delete cascade,
  label          text not null,
  url            text not null check (url ~* '^https?://'),
  sort_order     int  not null default 0
);
create index competition_links_comp_idx on public.competition_links (competition_id);

create table public.competition_rounds (
  id              uuid primary key default gen_random_uuid(),
  competition_id  uuid not null references public.competitions (id) on delete cascade,
  name            text not null check (length(btrim(name)) > 0),
  round_order     int  not null check (round_order > 0),
  is_registration boolean not null default false,       -- the Registration round; its end date IS the registration deadline
  start_date      date,
  end_date        date,
  date_label      text,                                 -- optional free-text date (kept for imported data); cleared when dates change
  description     text not null default '',
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint rounds_dates_ok check (start_date is null or end_date is null or end_date >= start_date),
  constraint rounds_order_unique unique (competition_id, round_order) deferrable initially deferred,
  constraint rounds_id_comp_unique unique (id, competition_id)
);
create unique index one_registration_round_per_competition on public.competition_rounds (competition_id) where is_registration;
create index competition_rounds_comp_idx on public.competition_rounds (competition_id, round_order);
create trigger rounds_updated before update on public.competition_rounds for each row execute function public.set_updated_at();

create table public.round_tasks (
  id         uuid primary key default gen_random_uuid(),
  round_id   uuid not null references public.competition_rounds (id) on delete cascade,
  label      text not null,
  done       boolean not null default false,
  sort_order int not null default 0
);
create index round_tasks_round_idx on public.round_tasks (round_id);

-- ---------------------------------------------------------------------
-- Registrations (a member taking part in a competition) + per-round results
-- ---------------------------------------------------------------------
create table public.registrations (
  id             uuid primary key default gen_random_uuid(),
  competition_id uuid not null references public.competitions (id) on delete cascade,
  member_id      uuid not null references public.members (id) on delete cascade,
  final_result   text,                                   -- e.g. "1st Runner-Up"; only for members who finished every round
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint registrations_unique_member unique (competition_id, member_id),   -- no duplicate registrations
  constraint registrations_id_comp_unique unique (id, competition_id)
);
create index registrations_member_idx on public.registrations (member_id);
create trigger registrations_updated before update on public.registrations for each row execute function public.set_updated_at();

-- A row exists for every round a registration has REACHED. Rounds after the first
-- non-qualified one never get a row => they are never shown or activated.
create table public.round_results (
  id              uuid primary key default gen_random_uuid(),
  registration_id uuid not null,
  round_id        uuid not null,
  competition_id  uuid not null,
  status          text not null default 'pending' check (status in ('pending', 'qualified', 'not_qualified')),
  note            text,                                  -- for not_qualified this is the post-mortem / evaluation note
  decided_at      timestamptz,
  decided_by      uuid,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint round_results_unique unique (registration_id, round_id),
  -- composite FKs guarantee the round belongs to the same competition as the registration
  constraint round_results_reg_fk   foreign key (registration_id, competition_id) references public.registrations (id, competition_id) on delete cascade,
  constraint round_results_round_fk foreign key (round_id, competition_id) references public.competition_rounds (id, competition_id) on delete cascade
);
create index round_results_round_idx on public.round_results (round_id);
create trigger round_results_updated before update on public.round_results for each row execute function public.set_updated_at();

create table public.qualification_history (
  id              uuid primary key default gen_random_uuid(),
  registration_id uuid not null references public.registrations (id) on delete cascade,
  round_id        uuid references public.competition_rounds (id) on delete set null,
  round_name      text not null,                          -- snapshot, survives round deletion/renaming
  old_status      text check (old_status in ('pending', 'qualified', 'not_qualified')),   -- null = round was not reached
  new_status      text check (new_status in ('pending', 'qualified', 'not_qualified')),   -- null = round result removed
  note            text,
  changed_by      uuid,
  changed_at      timestamptz not null default now()
);
create index qualification_history_reg_idx on public.qualification_history (registration_id, changed_at);

-- ---------------------------------------------------------------------
-- Notifications
-- ---------------------------------------------------------------------
create table public.notifications (
  id             uuid primary key default gen_random_uuid(),
  competition_id uuid not null references public.competitions (id) on delete cascade,
  kind           text not null check (kind in ('deadline_reminder', 'no_members')),
  milestone      smallint not null check (milestone in (14, 7, 3, 1)),   -- H-14 / H-7 / H-3 / H-1
  deadline_date  date not null,
  severity       text not null check (severity in ('info', 'warning', 'urgent', 'critical')),
  title          text not null,
  message        text not null,
  is_read        boolean not null default false,
  read_at        timestamptz,
  created_at     timestamptz not null default now(),
  -- one notification per competition + kind + milestone (+ deadline, so a moved deadline can remind again)
  constraint notifications_no_duplicates unique (competition_id, kind, milestone, deadline_date)
);
create index notifications_unread_idx on public.notifications (is_read, created_at desc);

create or replace function public.notifications_read_at()
returns trigger language plpgsql as $$
begin
  if new.is_read and not old.is_read then new.read_at := now();
  elsif not new.is_read then new.read_at := null; end if;
  return new;
end $$;
create trigger notifications_read_at before update on public.notifications for each row execute function public.notifications_read_at();

-- =====================================================================
-- Progression engine
-- =====================================================================

-- Per-registration progress. Internal base view (never exposed to API roles) ...
create view public._registration_status as
select reg.id            as registration_id,
       reg.competition_id,
       reg.member_id,
       reg.final_result,
       reg.created_at    as registered_at,
       cur.round_id      as current_round_id,
       cur.name          as current_round_name,
       cur.round_order   as current_round_order,
       cur.status        as current_round_status,
       case
         when cur.round_id is null                                      then 'active'
         when cur.status = 'not_qualified'                              then 'eliminated'
         when cur.status = 'qualified' and not cur.is_registration
              and cur.round_order = lastr.max_order                     then 'completed'
         else 'active'
       end as status
from public.registrations reg
left join lateral (
  select rr.round_id, r.name, r.round_order, r.is_registration, rr.status
  from public.round_results rr join public.competition_rounds r on r.id = rr.round_id
  where rr.registration_id = reg.id
  order by r.round_order desc limit 1
) cur on true
left join lateral (
  select max(round_order) as max_order from public.competition_rounds where competition_id = reg.competition_id
) lastr on true;

-- ... and the admin-facing wrapper: returns rows only for the admin.
create view public.registration_progress as
select * from public._registration_status where public.is_admin();

-- Brings one registration's round results in line with the rules:
--   results exist for every round up to and including the first round that is not 'qualified'.
-- Self-healing: also used after rounds are added/removed/reordered and after decisions change.
create or replace function public._recompute_progress(p_reg uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_comp uuid; r record; res record; prev_ok boolean := true; v_status text; v_actor uuid := auth.uid();
begin
  select competition_id into v_comp from registrations where id = p_reg;
  if v_comp is null then return; end if;

  for r in select id, name, is_registration from competition_rounds where competition_id = v_comp order by round_order loop
    select * into res from round_results where registration_id = p_reg and round_id = r.id;
    if prev_ok then
      if not found then
        v_status := case when r.is_registration then 'qualified' else 'pending' end;
        insert into round_results (registration_id, round_id, competition_id, status, decided_at, decided_by)
          values (p_reg, r.id, v_comp, v_status, case when r.is_registration then now() end, v_actor);
        insert into qualification_history (registration_id, round_id, round_name, old_status, new_status, note, changed_by)
          values (p_reg, r.id, r.name, null, v_status,
                  case when r.is_registration then 'Registered — completed automatically' else 'Round unlocked' end, v_actor);
      else
        v_status := res.status;
      end if;
      prev_ok := (v_status = 'qualified');
    elsif found then
      -- an earlier round is no longer 'qualified': this round must disappear
      insert into qualification_history (registration_id, round_id, round_name, old_status, new_status, note, changed_by)
        values (p_reg, r.id, r.name, res.status, null, 'Progress reset because an earlier round result changed', v_actor);
      delete from round_results where id = res.id;
    end if;
  end loop;

  -- a final result only makes sense for someone who finished every round
  if exists (select 1 from registrations where id = p_reg and final_result is not null)
     and coalesce((select status from _registration_status where registration_id = p_reg), '') <> 'completed' then
    update registrations set final_result = null where id = p_reg;
  end if;
end $$;

create or replace function public._recompute_competition(p_comp uuid)
returns void language plpgsql security definer set search_path = public as $$
declare x uuid;
begin
  for x in select id from registrations where competition_id = p_comp loop
    perform public._recompute_progress(x);
  end loop;
end $$;

create or replace function public._apply_decision(p_reg uuid, p_round uuid, p_status text, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare reg registrations; rnd competition_rounds; res round_results; v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if p_status not in ('pending', 'qualified', 'not_qualified') then raise exception 'Invalid qualification status: %', p_status; end if;
  select * into reg from registrations where id = p_reg;
  if not found then raise exception 'Registration not found'; end if;
  select * into rnd from competition_rounds where id = p_round and competition_id = reg.competition_id;
  if not found then raise exception 'Round not found in this competition'; end if;
  if rnd.is_registration then raise exception 'The registration round is completed automatically when a member is assigned'; end if;
  select * into res from round_results where registration_id = p_reg and round_id = p_round for update;
  if not found then raise exception 'This member has not reached "%" yet', rnd.name; end if;
  if p_status = 'not_qualified' and v_note is null then
    raise exception 'A post-mortem / evaluation note is required when a member is not qualified';
  end if;
  if res.status = p_status and res.note is not distinct from v_note then return; end if;

  update round_results
     set status = p_status, note = v_note,
         decided_at = case when p_status = 'pending' then null else now() end, decided_by = auth.uid()
   where id = res.id;
  insert into qualification_history (registration_id, round_id, round_name, old_status, new_status, note, changed_by)
    values (p_reg, p_round, rnd.name, res.status, p_status, v_note, auth.uid());

  perform public._recompute_progress(p_reg);   -- unlock next round / drop later rounds
  update competitions set updated_at = now() where id = reg.competition_id;
end $$;

-- Admin entry point used by the app
create or replace function public.set_qualification(p_registration_id uuid, p_round_id uuid, p_status text, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Not authorized' using errcode = '42501'; end if;
  perform public._apply_decision(p_registration_id, p_round_id, p_status, p_note);
end $$;

-- --- triggers keeping progression consistent --------------------------------
create or replace function public.trg_registration_insert()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce(current_setting('competrack.skip_recompute', true), '') <> 'on' then
    perform public._recompute_progress(new.id);
  end if;
  update competitions set updated_at = now() where id = new.competition_id;
  return new;
end $$;
create trigger registrations_after_insert after insert on public.registrations for each row execute function public.trg_registration_insert();

create or replace function public.trg_registration_delete()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from competitions where id = old.competition_id) then   -- false while a competition is being deleted
    update competitions set updated_at = now() where id = old.competition_id;
    if coalesce(current_setting('competrack.skip_recompute', true), '') <> 'on' then
      perform public.generate_deadline_notifications(old.competition_id);       -- e.g. last member removed => "no members" alert
    end if;
  end if;
  return old;
end $$;
create trigger registrations_after_delete after delete on public.registrations for each row execute function public.trg_registration_delete();

create or replace function public.trg_round_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_comp uuid := coalesce(new.competition_id, old.competition_id);
begin
  if coalesce(current_setting('competrack.skip_recompute', true), '') <> 'on'
     and exists (select 1 from competitions where id = v_comp) then
    perform public._recompute_competition(v_comp);
    update competitions set updated_at = now() where id = v_comp;
  end if;
  return coalesce(new, old);
end $$;
create trigger rounds_after_change after insert or delete or update of round_order, is_registration on public.competition_rounds
  for each row execute function public.trg_round_change();

-- The Registration round always ends on the registration deadline (single source of truth = competitions.registration_deadline)
create or replace function public.trg_round_before()
returns trigger language plpgsql as $$
declare v_deadline date;
begin
  if new.is_registration then
    select registration_deadline into v_deadline from competitions where id = new.competition_id;
    new.end_date := v_deadline;
    if new.start_date is not null and new.start_date > v_deadline then new.start_date := v_deadline; end if;
  end if;
  if tg_op = 'UPDATE'
     and (old.start_date, old.end_date) is distinct from (new.start_date, new.end_date)
     and new.date_label is not distinct from old.date_label then
    new.date_label := null;   -- a stale free-text label must not contradict the new dates
  end if;
  return new;
end $$;
create trigger rounds_before before insert or update on public.competition_rounds for each row execute function public.trg_round_before();

create or replace function public.trg_competition_deadline()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    update competition_rounds set end_date = new.registration_deadline where competition_id = new.id and is_registration;
  end if;
  if coalesce(current_setting('competrack.skip_recompute', true), '') <> 'on' then
    perform public.generate_deadline_notifications(new.id);
  end if;
  return new;
end $$;
create trigger competitions_deadline after insert or update of registration_deadline on public.competitions
  for each row execute function public.trg_competition_deadline();

-- final_result may only be set for members who completed every round
create or replace function public.trg_final_result_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.final_result := nullif(btrim(coalesce(new.final_result, '')), '');
  if new.final_result is not null and new.final_result is distinct from old.final_result
     and coalesce((select status from _registration_status where registration_id = new.id), '') <> 'completed' then
    raise exception 'A final result can only be recorded after the member qualifies in the final round';
  end if;
  return new;
end $$;
create trigger registrations_final_guard before update of final_result on public.registrations
  for each row execute function public.trg_final_result_guard();

-- =====================================================================
-- Save a competition (+ links, rounds, checklist, members) atomically
-- p = { id?, competition:{...}, links:[{label,url}], rounds:[{id?,name,is_registration,start_date,end_date,description,tasks:[{label,done}]}], member_ids:[uuid] }
-- Round order = array order.
-- =====================================================================
create or replace function public.save_competition(p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  cid uuid := nullif(p ->> 'id', '')::uuid;
  c jsonb := p -> 'competition';
  r jsonb; l jsonb; t jsonb; rid uuid; ord int := 0; lord int := 0; tord int;
  keep uuid[]; mids uuid[];
begin
  if not public.is_admin() then raise exception 'Not authorized' using errcode = '42501'; end if;
  if c is null then raise exception 'Missing competition data'; end if;
  perform set_config('competrack.skip_recompute', 'on', true);   -- recompute once, at the end

  if cid is null then
    insert into competitions (title, organizer, category, level, description, ratio, registration_deadline,
                              poster_url, poster_lines, poster_color_a, poster_color_b, poster_tag)
    values (btrim(c ->> 'title'), coalesce(c ->> 'organizer', ''), coalesce(c ->> 'category', ''),
            nullif(c ->> 'level', ''), coalesce(c ->> 'description', ''), coalesce(nullif(c ->> 'ratio', ''), '3:4'),
            (c ->> 'registration_deadline')::date, nullif(c ->> 'poster_url', ''),
            coalesce(array(select jsonb_array_elements_text(coalesce(c -> 'poster_lines', '[]'))), '{}'),
            coalesce(nullif(c ->> 'poster_color_a', ''), '#4b0f8a'), coalesce(nullif(c ->> 'poster_color_b', ''), '#260849'),
            coalesce(c ->> 'poster_tag', ''))
    returning id into cid;
  else
    update competitions set
      title = btrim(c ->> 'title'), organizer = coalesce(c ->> 'organizer', ''), category = coalesce(c ->> 'category', ''),
      level = nullif(c ->> 'level', ''), description = coalesce(c ->> 'description', ''),
      ratio = coalesce(nullif(c ->> 'ratio', ''), '3:4'), registration_deadline = (c ->> 'registration_deadline')::date,
      poster_url = nullif(c ->> 'poster_url', ''),
      poster_lines = coalesce(array(select jsonb_array_elements_text(coalesce(c -> 'poster_lines', '[]'))), '{}'),
      poster_color_a = coalesce(nullif(c ->> 'poster_color_a', ''), '#4b0f8a'),
      poster_color_b = coalesce(nullif(c ->> 'poster_color_b', ''), '#260849'),
      poster_tag = coalesce(c ->> 'poster_tag', '')
    where id = cid;
    if not found then raise exception 'Competition not found'; end if;
  end if;

  -- links
  delete from competition_links where competition_id = cid;
  for l in select * from jsonb_array_elements(coalesce(p -> 'links', '[]')) loop
    if btrim(coalesce(l ->> 'url', '')) <> '' then
      lord := lord + 1;
      insert into competition_links (competition_id, label, url, sort_order)
      values (cid, coalesce(nullif(btrim(l ->> 'label'), ''), l ->> 'url'), btrim(l ->> 'url'), lord);
    end if;
  end loop;

  -- rounds
  select coalesce(array_agg((x ->> 'id')::uuid), '{}') into keep
    from jsonb_array_elements(coalesce(p -> 'rounds', '[]')) x where nullif(x ->> 'id', '') is not null;
  delete from competition_rounds where competition_id = cid and id <> all (keep);
  update competition_rounds set is_registration = false where competition_id = cid and is_registration;  -- avoids transient unique clash

  for r in select * from jsonb_array_elements(coalesce(p -> 'rounds', '[]')) loop
    ord := ord + 1;
    rid := nullif(r ->> 'id', '')::uuid;
    if rid is null then
      insert into competition_rounds (competition_id, name, round_order, is_registration, start_date, end_date, description)
      values (cid, btrim(r ->> 'name'), ord, coalesce((r ->> 'is_registration')::boolean, false),
              nullif(r ->> 'start_date', '')::date, nullif(r ->> 'end_date', '')::date, coalesce(r ->> 'description', ''))
      returning id into rid;
    else
      update competition_rounds set name = btrim(r ->> 'name'), round_order = ord,
             is_registration = coalesce((r ->> 'is_registration')::boolean, false),
             start_date = nullif(r ->> 'start_date', '')::date, end_date = nullif(r ->> 'end_date', '')::date,
             description = coalesce(r ->> 'description', '')
       where id = rid and competition_id = cid;
      if not found then raise exception 'Round does not belong to this competition'; end if;
    end if;
    delete from round_tasks where round_id = rid;
    tord := 0;
    for t in select * from jsonb_array_elements(coalesce(r -> 'tasks', '[]')) loop
      if btrim(coalesce(t ->> 'label', '')) <> '' then
        tord := tord + 1;
        insert into round_tasks (round_id, label, done, sort_order)
        values (rid, btrim(t ->> 'label'), coalesce((t ->> 'done')::boolean, false), tord);
      end if;
    end loop;
  end loop;

  -- members
  if p ? 'member_ids' then
    select coalesce(array_agg(x::uuid), '{}') into mids from jsonb_array_elements_text(coalesce(p -> 'member_ids', '[]')) x;
    delete from registrations where competition_id = cid and member_id <> all (mids);
    insert into registrations (competition_id, member_id)
      select cid, m from unnest(mids) m on conflict (competition_id, member_id) do nothing;
  end if;

  perform set_config('competrack.skip_recompute', 'off', true);
  perform public._recompute_competition(cid);
  perform public.generate_deadline_notifications(cid);
  update competitions set updated_at = now() where id = cid;
  return cid;
end $$;

-- =====================================================================
-- Deadline reminders  (H-14 / H-7 / H-3 / H-1  +  "no members assigned")
-- Idempotent: the unique constraint on notifications prevents duplicates.
-- A competition falls into the smallest milestone bucket >= days left, so a missed
-- cron run is caught up and a brand-new competition does not get every old milestone.
-- =====================================================================
create or replace function public.generate_deadline_notifications(p_competition uuid default null)
returns integer language plpgsql security definer set search_path = public as $$
declare
  today date := public.app_today();
  c record; d int; ms int; sev text; sev2 text; v_regs int; created int := 0; n int; when_txt text;
begin
  for c in select id, title, registration_deadline from competitions
            where registration_deadline >= today and (p_competition is null or id = p_competition) loop
    d := c.registration_deadline - today;
    if d > 14 then continue; end if;
    ms  := case when d <= 1 then 1 when d <= 3 then 3 when d <= 7 then 7 else 14 end;
    sev := case ms when 14 then 'info' when 7 then 'warning' when 3 then 'urgent' else 'critical' end;
    when_txt := case d when 0 then 'today' when 1 then 'tomorrow' else 'in ' || d || ' days' end;
    select count(*) into v_regs from registrations where competition_id = c.id;

    insert into notifications (competition_id, kind, milestone, deadline_date, severity, title, message)
    values (c.id, 'deadline_reminder', ms, c.registration_deadline, sev,
            'H-' || ms || ' · Registration closes ' || when_txt,
            '“' || c.title || '” registration deadline is ' || to_char(c.registration_deadline, 'DD Mon YYYY') ||
            ' (' || when_txt || '). ' ||
            case when v_regs = 0 then 'No members are assigned yet.'
                 else v_regs || ' member' || case when v_regs = 1 then ' is' else 's are' end || ' assigned.' end)
    on conflict (competition_id, kind, milestone, deadline_date) do nothing;
    get diagnostics n = row_count; created := created + n;

    if v_regs = 0 then
      sev2 := case sev when 'info' then 'warning' when 'warning' then 'urgent' else 'critical' end;   -- one level higher: priority
      insert into notifications (competition_id, kind, milestone, deadline_date, severity, title, message)
      values (c.id, 'no_members', ms, c.registration_deadline, sev2,
              'No members assigned · H-' || ms,
              '“' || c.title || '” closes registration ' || when_txt || ' (' || to_char(c.registration_deadline, 'DD Mon YYYY') ||
              ') but has no members assigned. Assign members before the deadline.')
      on conflict (competition_id, kind, milestone, deadline_date) do nothing;
      get diagnostics n = row_count; created := created + n;
    end if;
  end loop;
  return created;
end $$;

-- Admin-callable catch-up (the app calls it on login/dashboard load; the cron job does the real work)
create or replace function public.run_deadline_check()
returns integer language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Not authorized' using errcode = '42501'; end if;
  return public.generate_deadline_notifications(null);
end $$;

-- =====================================================================
-- Public (read-only, aggregated, no personal data) views for the public timeline
-- These intentionally run with the owner's rights (security definer views).
-- =====================================================================
create view public.public_round_stats as
select r.id as round_id, r.competition_id,
       count(rr.id)::int                                              as reached,
       (count(rr.id) filter (where rr.status = 'qualified'))::int     as qualified,
       (count(rr.id) filter (where rr.status = 'pending'))::int       as pending,
       (count(rr.id) filter (where rr.status = 'not_qualified'))::int as not_qualified
from public.competition_rounds r left join public.round_results rr on rr.round_id = r.id
group by r.id, r.competition_id;

create view public.public_competition_stats as
select c.id as competition_id,
       count(p.registration_id)::int                                              as participants,
       (count(p.registration_id) filter (where p.status = 'active'))::int         as active_count,
       (count(p.registration_id) filter (where p.status = 'completed'))::int      as completed_count,
       (count(p.registration_id) filter (where p.status = 'eliminated'))::int     as eliminated_count,
       coalesce(array_agg(distinct btrim(p.final_result)) filter (where nullif(btrim(p.final_result), '') is not null), '{}'::text[]) as results,
       -- post-mortem notes are only published when nobody is left in the competition
       case when count(p.registration_id) > 0 and count(p.registration_id) filter (where p.status <> 'eliminated') = 0
            then coalesce((select array_agg(rr.note order by rr.decided_at)
                             from public.round_results rr
                            where rr.competition_id = c.id and rr.status = 'not_qualified' and rr.note is not null), '{}'::text[])
            else '{}'::text[] end as notes
from public.competitions c left join public._registration_status p on p.competition_id = c.id
group by c.id;

-- =====================================================================
-- Row Level Security
-- =====================================================================
alter table public.admin_users           enable row level security;
alter table public.members               enable row level security;
alter table public.competitions          enable row level security;
alter table public.competition_links     enable row level security;
alter table public.competition_rounds    enable row level security;
alter table public.round_tasks           enable row level security;
alter table public.registrations         enable row level security;
alter table public.round_results         enable row level security;
alter table public.qualification_history enable row level security;
alter table public.notifications         enable row level security;

-- admin_users: an admin may see their own row; nobody can write through the API (the service role does that)
create policy admin_users_self_read on public.admin_users for select to authenticated using (user_id = auth.uid());

-- public read, admin write
create policy competitions_public_read on public.competitions       for select to anon, authenticated using (true);
create policy competitions_admin_write  on public.competitions       for all    to authenticated using (public.is_admin()) with check (public.is_admin());
create policy links_public_read         on public.competition_links  for select to anon, authenticated using (true);
create policy links_admin_write         on public.competition_links  for all    to authenticated using (public.is_admin()) with check (public.is_admin());
create policy rounds_public_read        on public.competition_rounds for select to anon, authenticated using (true);
create policy rounds_admin_write        on public.competition_rounds for all    to authenticated using (public.is_admin()) with check (public.is_admin());
create policy tasks_public_read         on public.round_tasks        for select to anon, authenticated using (true);
create policy tasks_admin_write         on public.round_tasks        for all    to authenticated using (public.is_admin()) with check (public.is_admin());

-- admin only (no policy for anon => no access)
create policy members_admin       on public.members               for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy registrations_admin on public.registrations        for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy results_admin       on public.round_results         for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy history_admin       on public.qualification_history for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy notifications_admin on public.notifications         for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- table privileges: defence in depth on top of RLS
revoke all on public.admin_users, public.members, public.registrations, public.round_results,
              public.qualification_history, public.notifications, public.registration_progress from anon;
revoke all on public._registration_status from public, anon, authenticated;
revoke insert, update, delete, truncate on public.competitions, public.competition_links,
              public.competition_rounds, public.round_tasks from anon;
grant select on public.competitions, public.competition_links,
              public.competition_rounds, public.round_tasks to anon, authenticated;
grant insert, update, delete on public.competitions, public.competition_links,
              public.competition_rounds, public.round_tasks to authenticated;
grant select, insert, update, delete on public.members, public.registrations, public.round_results,
              public.qualification_history, public.notifications to authenticated;
grant select on public.registration_progress to authenticated;
revoke all on public.admin_users from authenticated;
grant select on public.admin_users to authenticated;
grant select on public.public_round_stats, public.public_competition_stats to anon, authenticated;

-- function privileges: internal helpers are not callable through the API
revoke all on function public._recompute_progress(uuid), public._recompute_competition(uuid),
              public._apply_decision(uuid, uuid, text, text), public.generate_deadline_notifications(uuid),
              public.trg_registration_insert(), public.trg_registration_delete(), public.trg_round_change(),
              public.trg_competition_deadline(), public.trg_final_result_guard()
  from public, anon, authenticated;
revoke all on function public.set_qualification(uuid, uuid, text, text), public.save_competition(jsonb),
              public.run_deadline_check() from public, anon;
grant execute on function public.set_qualification(uuid, uuid, text, text), public.save_competition(jsonb),
              public.run_deadline_check() to authenticated;
grant execute on function public.is_admin() to anon, authenticated;

-- =====================================================================
-- Scheduler: pg_cron runs the reminder engine every day at 00:10 UTC (07:10 WIB),
-- whether or not anybody is logged in.  (Enable the extension in Dashboard ->
-- Database -> Extensions if this block reports that pg_cron is unavailable.)
-- =====================================================================
do $$
begin
  create extension if not exists pg_cron;
  if exists (select 1 from cron.job where jobname = 'competrack-deadline-reminders') then
    perform cron.unschedule('competrack-deadline-reminders');
  end if;
  perform cron.schedule('competrack-deadline-reminders', '10 0 * * *', 'select public.generate_deadline_notifications()');
exception when others then
  raise warning 'pg_cron could not be configured automatically (%). Enable pg_cron and run: select cron.schedule(''competrack-deadline-reminders'', ''10 0 * * *'', ''select public.generate_deadline_notifications()'');', sqlerrm;
end $$;

-- Refresh PostgREST schema cache so newly created tables, views, and RPCs are immediately visible.
notify pgrst, 'reload schema';
