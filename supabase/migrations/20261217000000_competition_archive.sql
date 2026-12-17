-- =====================================================================
-- CompeTrack · automatic competition archive
--   * a competition is archived once its timeline has ended, or once
--     every participant has been eliminated
--   * archived competitions are hidden from the active timeline by the app
--   * archives are kept for 30 days (archived_at + 30 days) and then deleted
--   * pg_cron runs the maintenance daily, with no manual action required
-- Additive and safe to re-run.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Archive metadata (kept on the competition row so all existing
-- relationships cascade normally when the archive expires)
-- ---------------------------------------------------------------------
alter table public.competitions
  add column if not exists archived_at    timestamptz,
  add column if not exists archive_reason text;

alter table public.competitions
  drop constraint if exists competitions_archive_reason_check;
alter table public.competitions
  add constraint competitions_archive_reason_check
  check (archive_reason is null or archive_reason in ('timeline_ended', 'eliminated'));

create index if not exists competitions_archived_idx
  on public.competitions (archived_at) where archived_at is not null;

comment on column public.competitions.archived_at is
  'When the competition was archived. Rows are deleted automatically 30 days later.';
comment on column public.competitions.archive_reason is
  'Why it was archived: timeline_ended or eliminated.';

-- ---------------------------------------------------------------------
-- Last calendar date of a competition (registration deadline or any
-- round start/end date, whichever is latest).
-- ---------------------------------------------------------------------
create or replace function public._competition_last_date(p_comp uuid)
returns date language sql stable security definer set search_path = public as $$
  select greatest(
    c.registration_deadline,
    coalesce((
      select max(greatest(coalesce(r.start_date, r.end_date), coalesce(r.end_date, r.start_date)))
      from public.competition_rounds r
      where r.competition_id = c.id
    ), c.registration_deadline)
  )
  from public.competitions c
  where c.id = p_comp;
$$;

-- Archived competitions must not keep producing deadline reminders.
-- (Same function as the base schema, with archived rows skipped.)
create or replace function public.generate_deadline_notifications(p_competition uuid default null)
returns integer language plpgsql security definer set search_path = public as $$
declare
  today date := public.app_today();
  c record; d int; ms int; sev text; sev2 text; v_regs int; created int := 0; n int; when_txt text;
begin
  for c in select id, title, registration_deadline from competitions
            where archived_at is null
              and registration_deadline >= today
              and (p_competition is null or id = p_competition) loop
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
      sev2 := case sev when 'info' then 'warning' when 'warning' then 'urgent' else 'critical' end;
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

-- ---------------------------------------------------------------------
-- Archive eligible competitions. Idempotent: only rows with a null
-- archived_at are touched, so the 30-day clock never restarts.
-- ---------------------------------------------------------------------
create or replace function public.archive_eligible_competitions()
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_count integer;
begin
  update public.competitions c
     set archived_at = now(),
         archive_reason = case
           when public._competition_last_date(c.id) < public.app_today() then 'timeline_ended'
           else 'eliminated'
         end
   where c.archived_at is null
     and (
       -- the competition timeline is over
       public._competition_last_date(c.id) < public.app_today()
       -- or every participant has been eliminated (nobody active/completed)
       or (
         exists (select 1 from public.registrations r where r.competition_id = c.id)
         and not exists (
           select 1 from public._registration_status s
           where s.competition_id = c.id and s.status in ('active', 'completed')
         )
       )
     );
  get diagnostics v_count = row_count;
  return v_count;
end $$;

-- ---------------------------------------------------------------------
-- Delete archives older than the 30-day retention window. Deleting the
-- competition row cascades to its rounds, registrations, results,
-- history, links and notifications (all existing FK relationships).
-- ---------------------------------------------------------------------
create or replace function public.purge_expired_archives()
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_count integer;
begin
  delete from public.competitions
   where archived_at is not null
     and archived_at <= now() - interval '30 days';
  get diagnostics v_count = row_count;
  return v_count;
end $$;

-- One entry point for the scheduler (and for tests in the SQL editor).
create or replace function public.run_archive_maintenance()
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_archived integer;
  v_purged   integer;
begin
  v_archived := public.archive_eligible_competitions();
  v_purged   := public.purge_expired_archives();
  return jsonb_build_object('archived', v_archived, 'purged', v_purged, 'ran_at', now());
end $$;

-- Archive immediately when a result change eliminates the last participant,
-- instead of waiting for the next cron run. The function is idempotent.
create or replace function public.trg_archive_after_result()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.archive_eligible_competitions();
  return null;
end $$;

drop trigger if exists round_results_archive on public.round_results;
create trigger round_results_archive
  after insert or update of status on public.round_results
  for each row execute function public.trg_archive_after_result();

-- ---------------------------------------------------------------------
-- Internal functions are not callable through the API.
-- ---------------------------------------------------------------------
revoke all on function public._competition_last_date(uuid),
                       public.archive_eligible_competitions(),
                       public.purge_expired_archives(),
                       public.run_archive_maintenance(),
                       public.trg_archive_after_result()
  from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Scheduler: daily at 00:20 UTC (07:20 WIB), right after the reminder job.
-- ---------------------------------------------------------------------
do $$
begin
  create extension if not exists pg_cron;
  if exists (select 1 from cron.job where jobname = 'competrack-archive-maintenance') then
    perform cron.unschedule('competrack-archive-maintenance');
  end if;
  perform cron.schedule('competrack-archive-maintenance', '20 0 * * *', 'select public.run_archive_maintenance()');
exception when others then
  raise warning 'pg_cron could not be configured automatically (%). Enable pg_cron and run: select cron.schedule(''competrack-archive-maintenance'', ''20 0 * * *'', ''select public.run_archive_maintenance()'');', sqlerrm;
end $$;

-- Put already-eligible competitions into the archive immediately. The daily
-- job takes over from here (including deletion after the 30-day window).
select public.archive_eligible_competitions();

notify pgrst, 'reload schema';
