// One-time (or password-reset) setup for the single CompeTrack admin account.
//
//   SUPABASE_URL=https://<ref>.supabase.co \
//   SUPABASE_SERVICE_ROLE_KEY=<service role key> \
//   ADMIN_PASSWORD=<the admin password> \
//   node scripts/create-admin.mjs
//
// Optional: ADMIN_EMAIL (default admin@competrack.local — must equal VITE_ADMIN_EMAIL in the app).
//
// The service-role key and the password are read from the environment of the machine you run this on.
// They are never written to disk and never shipped in the website bundle. Supabase Auth stores only a
// bcrypt hash of the password.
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

function jwtRole(token) {
  const part = token.split('.')[1];
  if (!part) return null;
  try {
    const padded = part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '=');
    const payload = JSON.parse(Buffer.from(padded, 'base64').toString('utf8'));
    return typeof payload.role === 'string' ? payload.role : null;
  } catch {
    return null;
  }
}

const fileEnv = { ...loadEnvFile('.env'), ...loadEnvFile('.env.local') };
const SUPABASE_URL = (process.env.SUPABASE_URL || fileEnv.VITE_SUPABASE_URL || '').trim();
const SUPABASE_SERVICE_ROLE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
const email = (process.env.ADMIN_EMAIL || fileEnv.VITE_ADMIN_EMAIL || 'admin@competrack.local').trim().toLowerCase();
if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || !ADMIN_PASSWORD) {
  console.error('Missing SUPABASE_URL (or VITE_SUPABASE_URL in .env), SUPABASE_SERVICE_ROLE_KEY, or ADMIN_PASSWORD.');
  process.exit(1);
}

const keyRole = jwtRole(SUPABASE_SERVICE_ROLE_KEY);
if (SUPABASE_SERVICE_ROLE_KEY.startsWith('sb_publishable_') || keyRole === 'anon') {
  console.error('SUPABASE_SERVICE_ROLE_KEY is a public/anon key, not a service-role key. Use the secret key from Supabase Dashboard -> Project Settings -> API.');
  process.exit(1);
}

const sb = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { autoRefreshToken: false, persistSession: false } });

// Refuse to create an auth account against an empty/partial database: that used
// to leave an orphan auth user and produced the "database not detected" symptom.
const REQUIRED_RELATIONS = [
  'admin_users', 'members', 'competitions', 'competition_links', 'competition_rounds',
  'round_tasks', 'registrations', 'round_results', 'qualification_history', 'notifications',
  'public_round_stats', 'public_competition_stats', 'registration_progress',
];
const missing = [];
for (const relation of REQUIRED_RELATIONS) {
  // Use a real GET: PostgREST answers HEAD on a missing table with 204, which
  // would let this guard pass against an empty database.
  const { error } = await sb.from(relation).select('*').limit(1);
  if (error) {
    const detail = error.code === '42501'
      ? `${error.message || 'permission denied'} — service_role is missing grants; run 20261213000100_service_role_grants.sql`
      : error.message || error.details || error.hint || 'request failed';
    missing.push(`${relation}: ${detail}`);
  }
}
const fnCheck = await sb.rpc('is_admin');
if (fnCheck.error) {
  missing.push(`public.is_admin(): ${fnCheck.error.code === '42501'
    ? 'permission denied — run 20261213000100_service_role_grants.sql'
    : fnCheck.error.message}`);
}
if (missing.length) {
  console.error(`The database at ${SUPABASE_URL.replace(/\/+$/, '')} is not ready for admin setup.`);
  console.error('Apply supabase/migrations/ in order: schema, seed, view security, then service-role grants.');
  console.error('\nProblems:\n - ' + missing.join('\n - '));
  process.exit(1);
}

async function findUser() {
  for (let page = 1; page < 50; page++) {
    const { data, error } = await sb.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const hit = data.users.find((u) => (u.email || '').toLowerCase() === email);
    if (hit) return hit;
    if (data.users.length < 200) return null;
  }
  return null;
}

try {
  let user = await findUser();
  if (user) {
    const { error } = await sb.auth.admin.updateUserById(user.id, { password: ADMIN_PASSWORD, email_confirm: true });
    if (error) throw error;
    console.log(`Updated password for existing admin account ${email}`);
  } else {
    const { data, error } = await sb.auth.admin.createUser({ email, password: ADMIN_PASSWORD, email_confirm: true });
    if (error) throw error;
    user = data.user;
    console.log(`Created admin account ${email}`);
  }

  // Register as THE admin (the table allows exactly one row).
  const { data: existing, error: selErr } = await sb.from('admin_users').select('user_id');
  if (selErr) throw selErr;
  if (existing.length && existing[0].user_id !== user.id) {
    console.error('A different admin is already registered in public.admin_users. Remove that row first if you really want to replace the admin.');
    process.exit(1);
  }
  if (!existing.length) {
    const { error } = await sb.from('admin_users').insert({ user_id: user.id });
    if (error) throw error;
  }
  console.log('Done. You can now sign in on the website with the password only.');
  console.log('Run "npm run db:check" to verify the database from the app side.');
} catch (e) {
  console.error('Admin setup failed:', e?.message || e);
  process.exit(1);
}
