-- =====================================================================
-- CompeTrack · Restore service_role grants for server-side setup
--
-- Why this exists:
--   Supabase's 2026 Data API grants change no longer gives the API roles
--   automatic privileges on new tables in the public schema. The project
--   schema explicitly grants anon/authenticated, but the service role used by
--   scripts/create-admin.mjs (and other server-side maintenance) needs its own
--   grants. Without them:
--       permission denied for table admin_users (42501)
--       permission denied for function is_admin (42501)
--
--   service_role is a trusted server-only role (it bypasses RLS). These grants
--   never expose data to the browser: the service-role key must stay on the
--   machine running the script and must never be put in a VITE_* variable.
--
-- Only the objects that belong to CompeTrack are listed here (not
-- `ALL TABLES/FUNCTIONS`) so the migration cannot fail on extension-owned
-- objects that postgres does not have grant rights for.
--
-- Run after the schema migration. Safe to re-run.
-- =====================================================================

do $precheck$
begin
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    raise exception 'CompeTrack: role service_role does not exist. Run this on a Supabase project.';
  end if;
  if to_regclass('public.admin_users') is null or to_regclass('public.competitions') is null then
    raise exception 'CompeTrack: the CompeTrack schema is missing. Run 20261211000000_competrack_schema.sql first.';
  end if;
end $precheck$;

-- The service role needs both schema access and the app's table privileges.
grant usage on schema public to service_role;

grant select, insert, update, delete on
  public.admin_users,
  public.members,
  public.competitions,
  public.competition_links,
  public.competition_rounds,
  public.round_tasks,
  public.registrations,
  public.round_results,
  public.qualification_history,
  public.notifications
to service_role;

-- Read-only views used by the setup preflight and server-side checks.
grant select on
  public.public_round_stats,
  public.public_competition_stats,
  public.registration_progress
to service_role;

-- Functions used by the setup script or by server-side maintenance.
grant execute on function
  public.is_admin(),
  public.app_today(),
  public._recompute_progress(uuid),
  public._recompute_competition(uuid),
  public._apply_decision(uuid, uuid, text, text),
  public.set_qualification(uuid, uuid, text, text),
  public.save_competition(jsonb),
  public.generate_deadline_notifications(uuid),
  public.run_deadline_check()
to service_role;

-- Verify the admin setup path can actually read/write through PostgREST.
do $verify$
begin
  if not has_table_privilege('service_role', 'public.admin_users', 'SELECT')
     or not has_table_privilege('service_role', 'public.admin_users', 'INSERT') then
    raise exception 'CompeTrack: service_role still cannot read/write public.admin_users';
  end if;
  if not has_table_privilege('service_role', 'public.competitions', 'SELECT') then
    raise exception 'CompeTrack: service_role still cannot read public.competitions';
  end if;
  if not has_table_privilege('service_role', 'public.registration_progress', 'SELECT') then
    raise exception 'CompeTrack: service_role still cannot read public.registration_progress';
  end if;
  if not has_function_privilege('service_role', 'public.is_admin()', 'EXECUTE') then
    raise exception 'CompeTrack: service_role still cannot execute public.is_admin()';
  end if;
  if not has_function_privilege('service_role', 'public.save_competition(jsonb)', 'EXECUTE') then
    raise exception 'CompeTrack: service_role still cannot execute public.save_competition(jsonb)';
  end if;
end $verify$;

notify pgrst, 'reload schema';
