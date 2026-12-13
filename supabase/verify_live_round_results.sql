-- =====================================================================
-- CompeTrack · Verify live round results (run after the migrations)
--
-- This is a read-only diagnostic, not a migration. Run it in the Supabase
-- SQL editor. The summary row should show every column as true (or a count
-- greater than zero for the row counts).
-- =====================================================================

-- 1) View mode and API privileges. Every view must run with owner rights
--    (security_invoker=false); anon may read only the two public aggregates.
select c.relname                         as view_name,
       c.reloptions                      as options,
       has_table_privilege('anon', c.oid, 'SELECT')          as anon_can_read,
       has_table_privilege('authenticated', c.oid, 'SELECT') as authenticated_can_read
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in ('public_round_stats', 'public_competition_stats',
                    '_registration_status', 'registration_progress')
order by c.relname;

-- 2) One-line pass/fail summary.
select
  (select count(*) = 4
     from pg_class
    where oid in ('public.public_round_stats'::regclass,
                  'public.public_competition_stats'::regclass,
                  'public._registration_status'::regclass,
                  'public.registration_progress'::regclass)
      and not coalesce('security_invoker=true' = any(reloptions), false)) as views_owner_rights,
  has_table_privilege('anon', 'public.public_round_stats', 'SELECT')      as anon_round_stats,
  has_table_privilege('anon', 'public.public_competition_stats', 'SELECT') as anon_competition_stats,
  has_table_privilege('authenticated', 'public.registration_progress', 'SELECT') as admin_progress_grant,
  has_table_privilege('service_role', 'public.admin_users', 'SELECT')    as service_role_admin_users,
  has_function_privilege('service_role', 'public.is_admin()', 'EXECUTE') as service_role_is_admin,
  (select count(*) from public.public_round_stats)      as round_stats_rows,
  (select count(*) from public.public_competition_stats) as competition_stats_rows;

-- 3) Actual live aggregate data.
select *
from public.public_round_stats
order by competition_id, round_id;

select *
from public.public_competition_stats
order by competition_id;
