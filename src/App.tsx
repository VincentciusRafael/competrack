import { Component, lazy, Suspense, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { motion, useScroll, useSpring } from 'framer-motion';
import { TimelineFilterBar, type StatusFilter } from './TimelineFilterBar';
import { TimelineNodeCard } from './TimelineNodeCard';
import { useAuth } from './auth/AuthContext';
import { errMsg, fetchPublicData } from './lib/api';
import { buildPublicList } from './lib/derive';
import { configError, isConfigured } from './lib/supabase';
import { DEFAULT_THEME } from './tokens';
import type { PublicCompetition } from './types';

const Hero3DScene = lazy(() => import('./Hero3DScene').then((m) => ({ default: m.Hero3DScene })));

class SceneBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? null : this.props.children; }
}

export default function App() {
  const auth = useAuth();
  const [all, setAll] = useState<PublicCompetition[] | null>(null);
  const [error, setError] = useState('');
  const [warning, setWarning] = useState('');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [tier, setTier] = useState(-1);
  const [act, setAct] = useState(0);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [checks, setChecks] = useState<Record<string, number>>({});
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, { stiffness: 120, damping: 24 });

  const load = useCallback(() => {
    if (!isConfigured) return;
    setError('');
    setWarning('');
    fetchPublicData()
      .then(({ competitions, roundStats, compStats, warning: warningMsg }) => {
        const list = buildPublicList(competitions, roundStats, compStats);
        setAll(list);
        setWarning(warningMsg);
        // checklist ticks are a local, per-visitor view state (initialised from the saved checklist)
        const o: Record<string, number> = {};
        list.forEach((c) => c.stages.forEach((s) => s.tasks.forEach((t) => { o[t.id] = t.done ? 1 : 0; })));
        setChecks(o);
      })
      .catch((e) => setError(errMsg(e)));
  }, []);
  useEffect(load, [load]);

  const byTier = useMemo(() => (all ?? []).filter((c) => tier < 0 || c.filterTier === tier), [all, tier]);
  const list = byTier.filter((c) => status === 'all' || c.status === status);
  const counts: Record<StatusFilter, number> = {
    all: byTier.length,
    ongoing: byTier.filter((c) => c.status === 'ongoing').length,
    passed: byTier.filter((c) => c.status === 'passed').length,
    failed: byTier.filter((c) => c.status === 'failed').length,
  };
  const activeTier = list[act]?.theme ?? DEFAULT_THEME;

  useEffect(() => { document.body.dataset.t = String(activeTier); }, [activeTier]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(new Set());
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, []);

  const go = (i: number) => document.getElementById(`c${Math.max(0, Math.min(list.length - 1, i))}`)?.scrollIntoView({ behavior: 'smooth' });
  const toggle = (id: string) => setOpen((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  return (
    <>
      <SceneBoundary>
        <Suspense fallback={null}>
          <Hero3DScene tier={activeTier} />
        </Suspense>
      </SceneBoundary>
      <header>
        <Link className="brand" to="/">CompeTrack</Link>
        <TimelineFilterBar status={status} tier={tier} counts={counts}
          onStatus={(s) => { setStatus(s); setAct(0); }} onTier={(t) => { setTier(t); setAct(0); }} />
        <Link className="adm-link" to={auth.status === 'admin' ? '/admin' : '/admin/login'}>{auth.status === 'admin' ? 'Dashboard' : 'Admin'}</Link>
        <motion.div id="prog" style={{ scaleX }} />
      </header>
      <main>
        <section className="hero">
          <h1 className="gt">CompeTrack</h1>
          <p>Open any poster to see what happened in each round, with a dated log and a checklist you can tick.</p>
        </section>
        <div id="tl">
          {!isConfigured && <p className="empty">{configError}</p>}
          {isConfigured && error && <p className="empty">Could not load competitions: {error} <button className="adm-retry" onClick={load}>Try again</button></p>}
          {isConfigured && !error && warning && <p className="site-warn" role="status">{warning} <button className="adm-retry" onClick={load}>Retry</button></p>}
          {isConfigured && !error && all === null && <p className="empty">Loading competitions…</p>}
          {all !== null && all.length === 0 && <p className="empty">No competitions have been added yet. An admin can add one from the dashboard, or run the seed migration.</p>}
          {all !== null && all.length > 0 && list.length === 0 && <p className="empty">No competitions match. Pick another outcome or level.</p>}
          {list.map((c, pos) => (
            <TimelineNodeCard key={c.id} c={c} pos={pos} open={open.has(c.id)} checks={checks}
              onToggle={() => toggle(c.id)} onActive={() => setAct(pos)}
              onCheck={(k, v) => setChecks((s) => ({ ...s, [k]: v }))} />
          ))}
        </div>
      </main>
      <nav className="dots" aria-label="Chapters">
        {list.map((c, i) => <button key={c.id} className={`dot${i === act ? ' on' : ''}`} aria-label={`Go to ${c.title}`} title={c.title} onClick={() => go(i)} />)}
      </nav>
      <div className="ctl">
        <span>{list.length ? act + 1 : 0} / {list.length}</span>
        <button aria-label="Next competition" onClick={() => go(act + 1)}>↓</button>
        <button aria-label="Previous competition" onClick={() => go(act - 1)}>↑</button>
      </div>
    </>
  );
}
