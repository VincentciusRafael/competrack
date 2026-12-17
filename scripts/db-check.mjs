// Read-only database health check for CompeTrack.
//
// Uses the same public anon key as the website (from .env.local), so it tests
// exactly what a visitor and the admin UI can reach. It never needs the
// service-role key and never writes data.
//
//   npm run db:check
//
// Exit code 0 = the app can read all required objects. Exit code 1 = something
// in the database or environment still needs fixing (the output says what).

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createClient } from '@supabase/supabase-js';

function loadEnvFile(file) {
  const path = resolve(process.cwd(), file);
  if (!existsSync(path)) return {};
  const out = {};
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m && !line.trimStart().startsWith('#')) out[m[1]] = m[2].replace(/^['"]|['"]$/g, '').trim();
  }
  return out;
}

const fileEnv = { ...loadEnvFile('.env'), ...loadEnvFile('.env.local') };
const url = (process.env.VITE_SUPABASE_URL || fileEnv.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
const anonKey = (process.env.VITE_SUPABASE_ANON_KEY || fileEnv.VITE_SUPABASE_ANON_KEY || '').trim();

let configOk = true;
if (!url) {
  console.error('✗ VITE_SUPABASE_URL is missing. Copy .env.example to .env.local and fill it in.');
  configOk = false;
} else if (!/^https?:\/\//i.test(url)) {
  console.error('✗ VITE_SUPABASE_URL must start with http:// or https://.');
  configOk = false;
}
if (!anonKey) {
  console.error('✗ VITE_SUPABASE_ANON_KEY is missing. Copy .env.example to .env.local and fill it in.');
  configOk = false;
} else if (/^sb_secret_/i.test(anonKey)) {
  console.error('✗ VITE_SUPABASE_ANON_KEY contains a secret key. Use the public publishable/anon key.');
  configOk = false;
}
if (!configOk) process.exit(1);

let host = url;
try { host = new URL(url).host; } catch { /* keep url */ }

console.log(`CompeTrack database check · ${host}\n`);

const sb = createClient(url, anonKey, { auth: { autoRefreshToken: false, persistSession: false } });
const failures = [];
const warnings = [];
const passes = [];

const PUBLIC_RELATIONS = [
  ['competitions', 'competitions'],
  ['competition_rounds', 'rounds'],
  ['round_tasks', 'checklist tasks'],
  ['competition_links', 'competition links'],
];
const PUBLIC_VIEWS = ['public_round_stats', 'public_competition_stats'];
const PRIVATE_RELATIONS = ['members', 'registrations', 'round_results', 'admin_users', 'notifications', 'registration_progress', 'qualification_history'];

function hintFor(error, relation) {
  const code = error?.code ?? '';
  const msg = `${code} ${error?.message ?? ''}`;
  if (/invalid api key|invalid jwt|no api key/i.test(msg))
    return 'The anon/publishable key is not valid for this project. Check VITE_SUPABASE_ANON_KEY in .env.local.';
  if (code === 'PGRST205' || code === '42P01')
    return `The table/view "${relation}" does not exist. This project likely has the old v1 schema or no schema. Run supabase/migrations/ in order on the correct project.`;
  if (code === 'PGRST202')
    return 'A required database function is missing. Run the migrations in order.';
  if (code === '42501' || /permission denied|row-level security/i.test(error?.message ?? '')) {
    if (relation.startsWith('public_'))
      return `The view exists but its security mode/grants are wrong. Run supabase/migrations/20261213000000_fix_view_security.sql, then retry. Details: ${error.message}`;
    return `Permission denied by RLS/grants. Details: ${error.message}`;
  }
  if (/failed to fetch|network|load failed/i.test(msg))
    return `Cannot reach ${host}. Check your internet connection and VITE_SUPABASE_URL.`;
  return error?.message ?? 'Unknown error';
}

// 1. Auth endpoint reachability (no user session involved).
try {
  const res = await fetch(`${url}/auth/v1/health`, { headers: { apikey: anonKey } });
  if (res.ok) {
    passes.push('Supabase Auth endpoint is reachable');
  } else if (res.status === 401 || res.status === 403) {
    failures.push(`Supabase Auth rejected the anon key (HTTP ${res.status}). Check VITE_SUPABASE_ANON_KEY.`);
  } else {
    warnings.push(`Supabase Auth health returned HTTP ${res.status}.`);
  }
} catch {
  failures.push(`Cannot reach ${host}. Check your internet connection and VITE_SUPABASE_URL.`);
}

// 2. Public data the website needs.
for (const [relation, label] of PUBLIC_RELATIONS) {
  const { data, error, count } = await sb.from(relation).select('*', { count: 'exact' }).limit(1);
  if (error) failures.push(`${label} (${relation}): ${hintFor(error, relation)}`);
  else passes.push(`${label} readable (${count ?? data?.length ?? '?'} rows)`);
}

for (const view of PUBLIC_VIEWS) {
  const { data, error, count } = await sb.from(view).select('*', { count: 'exact' }).limit(1);
  if (error) failures.push(`public aggregate view ${view}: ${hintFor(error, view)}`);
  else passes.push(`public aggregate view ${view} readable (${count ?? data?.length ?? '?'} rows)`);
}

// 3. Admin-role function must exist and must not make anonymous visitors admins.
{
  const { data, error } = await sb.rpc('is_admin');
  if (error) failures.push(`public.is_admin() is missing or not callable: ${hintFor(error, 'public.is_admin()')}`);
  else if (data !== false) failures.push(`public.is_admin() returned ${JSON.stringify(data)} for an anonymous request; it must return false.`);
  else passes.push('public.is_admin() exists and returns false for visitors');
}

// 4. Private data must NOT be queryable with the anon key at all.
for (const relation of PRIVATE_RELATIONS) {
  const { data, error } = await sb.from(relation).select('*').limit(1);
  if (!error)
    failures.push(`SECURITY: anonymous visitors can query ${relation} (returned ${data?.length ?? 0} row(s)); expected permission denied. Check its grants/RLS immediately.`);
}

// 5. Seed data check.
{
  const { count, error } = await sb.from('competitions').select('*', { count: 'exact' }).limit(1);
  if (!error && count === 0)
    warnings.push('The database is connected but contains 0 competitions. Run supabase/migrations/20261211000100_competrack_seed_existing_data.sql (or create competitions in the admin area).');
}

// 6. Archive migration is optional: without it the app simply shows no archive.
{
  const { error } = await sb.from('competitions').select('archived_at, archive_reason').limit(1);
  if (error)
    warnings.push('Archive columns are missing; run supabase/migrations/20261217000000_competition_archive.sql to enable automatic archiving.');
  else
    passes.push('competition archive columns readable');
}

console.log(passes.map((p) => `✓ ${p}`).join('\n'));
if (warnings.length) console.log(`\n${warnings.map((w) => `! ${w}`).join('\n')}`);
if (failures.length) console.log(`\n${failures.map((f) => `✗ ${f}`).join('\n')}`);

console.log(
  `\n${passes.length} passed, ${warnings.length} warning(s), ${failures.length} failure(s).`,
);
if (failures.length) {
  console.log('\nFix the failures above, then run npm run db:check again.');
  process.exit(1);
}
console.log('\nThe app can read every object it needs. If the admin login fails, create/reset the admin account with npm run create-admin (needs the service-role key).');
