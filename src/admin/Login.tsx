import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { configError, isConfigured } from '../lib/supabase';

function EyeIcon({ open }: { open: boolean }) {
  return open ? (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  ) : (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m3 3 18 18" />
      <path d="M10.6 10.6a2 2 0 0 0 2.8 2.8" />
      <path d="M9.9 5.2A10.8 10.8 0 0 1 12 5c6.5 0 10 7 10 7a18.4 18.4 0 0 1-2.2 3.2" />
      <path d="M6.1 6.1A18.6 18.6 0 0 0 2 12s3.5 7 10 7a10.7 10.7 0 0 0 5.9-1.8" />
    </svg>
  );
}

/** Password-only sign-in for the single admin. The account email comes from VITE_ADMIN_EMAIL. */
export function Login() {
  const { status, login } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  const [pw, setPw] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  if (status === 'admin') return <Navigate to="/admin" replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!pw) return setErr('Enter the admin password.');
    setBusy(true); setErr('');
    try { await login(pw); setPw(''); setShowPw(false); nav((loc.state as { from?: string } | null)?.from || '/admin', { replace: true }); }
    catch (x) { setErr((x as Error).message); setPw(''); setShowPw(false); }
    finally { setBusy(false); }
  };
  return (
    <div className="ad-login">
      <form className="ad-card" onSubmit={submit}>
        <h1 className="gt">CompeTrack</h1>
        <p className="ad-sub">Admin sign-in</p>
        {!isConfigured && <p className="ad-err">{configError}</p>}
        <div className="ad-field">
          <label htmlFor="admin-password">Password</label>
          <div className="ad-pw">
            <input
              id="admin-password"
              type={showPw ? 'text' : 'password'}
              autoFocus
              autoComplete="current-password"
              value={pw}
              onChange={(e) => setPw(e.target.value)}
              aria-invalid={!!err}
            />
            <button
              type="button"
              className="ad-pw-toggle"
              onClick={() => setShowPw((v) => !v)}
              aria-label={showPw ? 'Hide password' : 'Show password'}
              aria-pressed={showPw}
              title={showPw ? 'Hide password' : 'Show password'}
            >
              <EyeIcon open={showPw} />
            </button>
          </div>
        </div>
        {err && <p className="ad-err" role="alert">{err}</p>}
        <div className="ad-actions" style={{ justifyContent: 'space-between' }}>
          <Link className="ad-btn" to="/">← Back to site</Link>
          <button className="ad-btn pri" type="submit" disabled={busy || !isConfigured}>{busy ? 'Signing in…' : 'Sign in'}</button>
        </div>
      </form>
    </div>
  );
}
