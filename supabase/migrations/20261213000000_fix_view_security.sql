-- =====================================================================
-- CompeTrack · Fix view security / API grants
--
-- Why this exists:
--   On Supabase, views may be created with `security_invoker = true`.
--   The public aggregate views then run with the caller's privileges and
--   fail with:
--       permission denied for table round_results
--       permission denied for view _registration_status
--   The admin-facing registration_progress view fails the same way, which
--   breaks the dashboard, competitions and members pages.
--
--   These views must run with the view owner's rights. They still expose
--   only aggregates (public views) or filter on is_admin() (admin view),
--   so no private member data becomes readable by anonymous visitors.
--
-- Run this after both earlier migrations. It is safe to re-run.
-- =====================================================================

-- Fail early (before changing anything) if the core schema is missing.
do $precheck$
declare missing text;
begin
  select string_agg(name, ', ') into missing
    from unnest(array[
      'public.public_round_stats',
      'public.public_competition_stats',
      'public._registration_status',
      'public.registration_progress'
    ]) as name
   where to_regclass(name) is null;
  if missing is not null then
    raise exception 'CompeTrack: missing view(s): %. Run 20261211000000_competrack_schema.sql first.', missing;
  end if;
end $precheck$;

-- Public timeline aggregates: owner-rights + no inlining into the caller's query.
alter view public.public_round_stats      set (security_invoker = false, security_barrier = true);
alter view public.public_competition_stats set (security_invoker = false, security_barrier = true);

-- Internal base view: owner-rights only; it stays revoked from API roles.
alter view public._registration_status set (security_invoker = false);

-- Admin progression view: owner-rights, but the WHERE is_admin() still returns
-- rows only to the signed-in admin. anon has no SELECT grant on this view.
alter view public.registration_progress set (security_invoker = false, security_barrier = true);

-- Re-assert the intended API grants (idempotent).
grant select on public.public_round_stats, public.public_competition_stats to anon, authenticated;
grant select on public.registration_progress to authenticated;
grant select on public.competitions, public.competition_links,
               public.competition_rounds, public.round_tasks to anon, authenticated;
grant execute on function public.is_admin() to anon, authenticated;

-- Verify the change actually took effect; otherwise make the migration fail loudly.
do $verify$
begin
  if not exists (select 1 from pg_class where oid = 'public.public_round_stats'::regclass
                 and not coalesce('security_invoker=true' = any(reloptions), false)) then
    raise exception 'CompeTrack: public_round_stats still runs as the invoker';
  end if;
  if not exists (select 1 from pg_class where oid = 'public.public_competition_stats'::regclass
                 and not coalesce('security_invoker=true' = any(reloptions), false)) then
    raise exception 'CompeTrack: public_competition_stats still runs as the invoker';
  end if;
  if not exists (select 1 from pg_class where oid = 'public._registration_status'::regclass
                 and not coalesce('security_invoker=true' = any(reloptions), false)) then
    raise exception 'CompeTrack: _registration_status still runs as the invoker';
  end if;
  if not exists (select 1 from pg_class where oid = 'public.registration_progress'::regclass
                 and not coalesce('security_invoker=true' = any(reloptions), false)) then
    raise exception 'CompeTrack: registration_progress still runs as the invoker';
  end if;
  if not has_table_privilege('anon', 'public.public_round_stats', 'SELECT')
     or not has_table_privilege('anon', 'public.public_competition_stats', 'SELECT') then
    raise exception 'CompeTrack: anon cannot select the public aggregate views';
  end if;
  if not has_table_privilege('authenticated', 'public.registration_progress', 'SELECT') then
    raise exception 'CompeTrack: authenticated cannot select registration_progress';
  end if;
end $verify$;

-- Ask PostgREST to reload its schema cache immediately.
notify pgrst, 'reload schema';
