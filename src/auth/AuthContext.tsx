import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ADMIN_EMAIL, isConfigured, SUPABASE_HOST, supabase } from '../lib/supabase';
import { runDeadlineCheck } from '../lib/api';

type Status = 'loading' | 'out' | 'admin';
interface Ctx { status: Status; login(password: string): Promise<void>; logout(): Promise<void> }
const AuthCtx = createContext<Ctx>({ status: 'loading', login: async () => {}, logout: async () => {} });
export const useAuth = () => useContext(AuthCtx);

/** The single admin role: a Supabase Auth session AND a row in public.admin_users (checked server-side by is_admin()). */
async function checkAdmin(): Promise<{ ok: boolean; missingSchema?: boolean; transient?: boolean }> {
  try {
    const { data, error } = await supabase.rpc('is_admin');
    if (error) {
      const msg = `${error.code ?? ''} ${error.message ?? ''}`;
      if (/PGRST202|42501|permission denied|schema cache/i.test(msg)) return { ok: false, missingSchema: true };
      if (/failed to fetch|network|load failed|timeout|fetch failed/i.test(msg)) return { ok: false, transient: true };
      return { ok: false };
    }
    return { ok: data === true };
  } catch {
    return { ok: false, transient: true };
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>(isConfigured ? 'loading' : 'out');

  useEffect(() => {
    if (!isConfigured) return;
    let alive = true;
    supabase.auth.getSession()
      .then(async ({ data }) => {
        if (!alive) return;
        if (!data.session) return setStatus('out');
        const admin = await checkAdmin();
        if (!alive) return;
        // A network blip must not erase a still-valid session; only a definitive "not admin" signs out.
        if (!admin.ok && !admin.transient) await supabase.auth.signOut().catch(() => {});
        setStatus(admin.ok ? 'admin' : 'out');
      })
      .catch(() => {
        if (alive) setStatus('out');
      });
    // keep this callback synchronous: awaiting supabase calls inside it can deadlock the auth lock
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') { setStatus('out'); return; }
      if (event === 'SIGNED_IN') {
        // Defer the Supabase calls outside the auth callback (the documented safe pattern).
        setTimeout(() => {
          if (!alive) return;
          checkAdmin()
            .then(async (admin) => {
              if (!alive) return;
              if (!admin.ok && !admin.transient) await supabase.auth.signOut().catch(() => {});
              if (alive) setStatus(admin.ok ? 'admin' : 'out');
            })
            .catch(() => { if (alive) setStatus('out'); });
        }, 0);
      }
    });
    return () => { alive = false; sub.subscription.unsubscribe(); };
  }, []);

  const login = useCallback(async (password: string) => {
    const email = ADMIN_EMAIL.toLowerCase();
    let error: Awaited<ReturnType<typeof supabase.auth.signInWithPassword>>['error'] = null;
    try {
      ({ error } = await supabase.auth.signInWithPassword({ email, password }));
    } catch {
      throw new Error(`Cannot reach Supabase at ${SUPABASE_HOST}. Check your internet connection and VITE_SUPABASE_URL in .env.local.`);
    }
    if (error) {
      if (error.status === 429 || /rate|too many/i.test(error.message)) throw new Error('Too many attempts. Please wait a moment and try again.');
      if (/email not confirmed/i.test(error.message)) throw new Error(`Email "${email}" is not confirmed in Supabase Auth.`);
      if (/invalid login credentials/i.test(error.message)) throw new Error(`Incorrect password, or no admin account exists for "${email}" yet. Run "npm run create-admin" with the Supabase service-role key to create or reset the admin password.`);
      throw new Error(error.message || 'Sign-in failed.');
    }
    const admin = await checkAdmin();
    if (!admin.ok) {
      if (!admin.transient) await supabase.auth.signOut().catch(() => {});
      if (admin.missingSchema) throw new Error('Database schema is not set up yet (missing public.is_admin / admin_users). Run the SQL files in supabase/migrations/ in order, then run npm run db:check.');
      if (admin.transient) throw new Error(`Signed in, but admin access could not be verified because ${SUPABASE_HOST} is unreachable. Check your connection and try again.`);
      throw new Error(`Signed in as "${email}", but this account is not registered in public.admin_users.`);
    }
    setStatus('admin');
    runDeadlineCheck().catch(() => {}); // catch-up for the daily scheduled job; idempotent
  }, []);

  const logout = useCallback(async () => {
    try { await supabase.auth.signOut(); } catch { /* the local UI must still leave the admin area */ }
    setStatus('out');
  }, []);
  const value = useMemo(() => ({ status, login, logout }), [status, login, logout]);
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}
