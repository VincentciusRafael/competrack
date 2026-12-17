import { useEffect, type ReactNode } from 'react';
import { NavLink, Navigate, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { Brand } from '../Brand';
import { Footer } from '../Footer';
import { configError, isConfigured } from '../lib/supabase';
import './admin.css';
import { CompetitionDetail } from './CompetitionDetail';
import { CompetitionForm } from './CompetitionForm';
import { Competitions } from './Competitions';
import { Dashboard } from './Dashboard';
import { Login } from './Login';
import { MemberDetail } from './MemberDetail';
import { Members } from './Members';
import { NotificationBell } from './NotificationBell';
import { UiProvider, useToast } from './ui';

/** Every admin route except /admin/login goes through this guard. Real enforcement is server-side (RLS). */
function RequireAdmin({ children }: { children: ReactNode }) {
  const { status } = useAuth();
  const loc = useLocation();
  if (!isConfigured) return <p className="empty">{configError}</p>;
  if (status === 'loading') return <p className="empty">Checking session…</p>;
  if (status !== 'admin') return <Navigate to="/admin/login" replace state={{ from: loc.pathname }} />;
  return <>{children}</>;
}

function Layout() {
  const { logout, status } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  useEffect(() => { document.body.dataset.t = '2'; }, []);
  // if the session disappears (e.g. signed out in another tab) leave the admin area
  useEffect(() => { if (status === 'out') nav('/admin/login', { replace: true }); }, [status, nav]);
  return (
    <>
      <header>
        <Brand />
        <nav className="ad-nav" aria-label="Admin">
          <NavLink end to="/admin">Dashboard</NavLink>
          <NavLink to="/admin/competitions">Competitions</NavLink>
          <NavLink to="/admin/members">Members</NavLink>
        </nav>
        <NotificationBell />
        <button className="adm-link" style={{ background: 'none', cursor: 'pointer' }}
          onClick={async () => { await logout(); toast.ok('Signed out.'); nav('/', { replace: true }); }}>Log out</button>
      </header>
      <main className="ad"><Outlet /></main>
    </>
  );
}

export default function AdminApp() {
  useEffect(() => { document.body.dataset.t = '2'; }, []);
  return (
    <UiProvider>
      <Routes>
        <Route path="login" element={<Login />} />
        <Route element={<RequireAdmin><Layout /></RequireAdmin>}>
          <Route index element={<Dashboard />} />
          <Route path="competitions" element={<Competitions />} />
          <Route path="competitions/new" element={<CompetitionForm />} />
          <Route path="competitions/:id" element={<CompetitionDetail />} />
          <Route path="competitions/:id/edit" element={<CompetitionForm />} />
          <Route path="members" element={<Members />} />
          <Route path="members/:id" element={<MemberDetail />} />
        </Route>
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Routes>
      <Footer />
    </UiProvider>
  );
}
