import { createClient } from '@supabase/supabase-js';

const rawUrl = import.meta.env.VITE_SUPABASE_URL?.trim() ?? '';
const url = rawUrl.replace(/\/+$/, '');
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() ?? '';

/** Host only, safe to show in error messages (never includes keys). */
export const SUPABASE_HOST = (() => {
  try { return new URL(url).host; } catch { return url || '(not set)'; }
})();

/** Decodes the role claim of a legacy Supabase JWT so we can refuse a service-role key in the browser. */
function jwtRole(token: string): string | null {
  const part = token.split('.')[1];
  if (!part) return null;
  try {
    const padded = part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '=');
    const payload = JSON.parse(atob(padded)) as { role?: unknown };
    return typeof payload.role === 'string' ? payload.role : null;
  } catch {
    return null;
  }
}

// A secret/service-role key must never be shipped to a browser. New Supabase
// secret keys start with sb_secret_; legacy ones are JWTs with role service_role.
const isSecretKey = anonKey.startsWith('sb_secret_') || jwtRole(anonKey) === 'service_role';

/** Why the app cannot talk to Supabase yet; empty when configured correctly. */
export const configError = !url
  ? 'VITE_SUPABASE_URL is missing. Copy .env.example to .env.local and fill it in.'
  : !/^https?:\/\//i.test(url)
    ? 'VITE_SUPABASE_URL must start with http:// or https://.'
    : !anonKey
      ? 'VITE_SUPABASE_ANON_KEY is missing. Copy .env.example to .env.local and fill it in.'
      : isSecretKey
        ? 'VITE_SUPABASE_ANON_KEY contains a secret/service-role key. Only the public publishable/anon key may be used in the browser.'
        : '';

/** False until .env.local is filled in correctly; the UI then shows setup instructions instead of crashing. */
export const isConfigured = !configError;

/** Technical identifier of the single admin account. Not a secret: the login form asks for the password only. */
export const ADMIN_EMAIL = import.meta.env.VITE_ADMIN_EMAIL?.trim() || 'admin@competrack.local';

// Only the public anon key is ever used in the browser. All privileged operations are enforced by Row Level Security.
export const supabase = createClient(
  isConfigured ? url : 'http://localhost:54321',
  isConfigured ? anonKey : 'not-configured',
  { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } },
);
