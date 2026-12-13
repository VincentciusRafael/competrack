import { lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter, Route, Routes } from 'react-router-dom';
import App from './App';
import { AuthProvider } from './auth/AuthContext';
import './index.css';

// The admin area is a separate chunk: public visitors never download it.
const AdminApp = lazy(() => import('./admin/AdminApp'));

createRoot(document.getElementById('root')!).render(
  <HashRouter>
    <AuthProvider>
      <Routes>
        <Route path="/admin/*" element={<Suspense fallback={<p className="empty">Loading…</p>}><AdminApp /></Suspense>} />
        <Route path="*" element={<App />} />
      </Routes>
    </AuthProvider>
  </HashRouter>,
);
