import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Member, QualStatus, RegStatus } from '../types';
import { errMsg } from '../lib/api';
import { REG_LABEL, STATUS_LABEL } from '../lib/format';

/* ---------- toasts ---------- */
interface Toast { id: number; kind: 'ok' | 'err'; text: string }
const ToastCtx = createContext<{ ok(t: string): void; err(t: string): void }>({ ok() {}, err() {} });
export const useToast = () => useContext(ToastCtx);

/* ---------- confirm dialog ---------- */
interface ConfirmOpts { title: string; message: ReactNode; confirmLabel?: string; danger?: boolean }
const ConfirmCtx = createContext<(o: ConfirmOpts) => Promise<boolean>>(async () => false);
export const useConfirm = () => useContext(ConfirmCtx);

export function UiProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [dlg, setDlg] = useState<(ConfirmOpts & { resolve(v: boolean): void }) | null>(null);
  const n = useRef(0);
  const push = useCallback((kind: Toast['kind'], text: string) => {
    const id = ++n.current;
    setToasts((t) => [...t, { id, kind, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'err' ? 7000 : 3500);
  }, []);
  const confirm = useCallback((o: ConfirmOpts) => new Promise<boolean>((resolve) => setDlg({ ...o, resolve })), []);
  const close = (v: boolean) => { dlg?.resolve(v); setDlg(null); };
  return (
    <ToastCtx.Provider value={{ ok: (t) => push('ok', t), err: (t) => push('err', t) }}>
      <ConfirmCtx.Provider value={confirm}>
        {children}
        <div className="ad-toasts" aria-live="polite">
          {toasts.map((t) => <div key={t.id} className={`ad-toast ${t.kind}`} role={t.kind === 'err' ? 'alert' : 'status'}>{t.text}</div>)}
        </div>
        {dlg && (
          <Modal title={dlg.title} onClose={() => close(false)} small>
            <div className="ad-msg">{dlg.message}</div>
            <div className="ad-actions">
              <button className="ad-btn" onClick={() => close(false)}>Cancel</button>
              <button className={`ad-btn ${dlg.danger ? 'danger' : 'pri'}`} autoFocus onClick={() => close(true)}>{dlg.confirmLabel ?? 'Confirm'}</button>
            </div>
          </Modal>
        )}
      </ConfirmCtx.Provider>
    </ToastCtx.Provider>
  );
}

/* ---------- modal ---------- */
export function Modal({ title, onClose, children, small, wide }: { title: string; onClose(): void; children: ReactNode; small?: boolean; wide?: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="ad-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`ad-modal${small ? ' small' : ''}${wide ? ' wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="ad-mhead"><h3>{title}</h3><button className="ad-x" aria-label="Close" onClick={onClose}>×</button></div>
        {children}
      </div>
    </div>
  );
}

/* ---------- small pieces ---------- */
export const Field = ({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) => (
  <label className="ad-field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>
);
export const Chip = ({ tone, children }: { tone: 'ok' | 'warn' | 'bad' | 'mute' | 'info'; children: ReactNode }) => <span className={`ad-chip ${tone}`}>{children}</span>;
export const QualChip = ({ s }: { s: QualStatus }) => <Chip tone={s === 'qualified' ? 'ok' : s === 'pending' ? 'warn' : 'bad'}>{STATUS_LABEL[s]}</Chip>;
export const RegChip = ({ s }: { s: RegStatus }) => <Chip tone={s === 'completed' ? 'ok' : s === 'active' ? 'warn' : 'bad'}>{REG_LABEL[s]}</Chip>;
export const Loading = () => <p className="ad-empty">Loading…</p>;
export const ErrorBox = ({ error, retry }: { error: string; retry(): void }) => (
  <div className="ad-empty" role="alert">Could not load data: {error} <button className="ad-btn sm" onClick={retry}>Try again</button></div>
);
export const SearchInput = ({ value, onChange, placeholder }: { value: string; onChange(v: string): void; placeholder: string }) => (
  <input className="ad-search" type="search" value={value} placeholder={placeholder} aria-label={placeholder} onChange={(e) => onChange(e.target.value)} />
);
export const norm = (s: string | null | undefined) => (s ?? '').toLowerCase();

/* ---------- data hook ---------- */
export function useData<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);
  const depKey = JSON.stringify(deps);
  const prevKey = useRef<string | null>(null);
  useEffect(() => {
    let alive = true;
    // A new id/dependency means the old row no longer belongs on screen.
    // A manual reload (tick) keeps the current data visible while it refreshes.
    if (prevKey.current !== null && prevKey.current !== depKey) setData(null);
    prevKey.current = depKey;
    setError('');
    fn().then((d) => { if (alive) { setData(d); setError(''); } }).catch((e) => { if (alive) setError(errMsg(e)); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick, depKey]);
  return { data, error, reload: () => setTick((t) => t + 1) };
}

/* ---------- member picker (multi-select with search) ---------- */
export function MemberPicker({ members, selected, onChange, disabledIds = [] }: {
  members: Pick<Member, 'id' | 'full_name' | 'student_id'>[];
  selected: string[]; onChange(ids: string[]): void; disabledIds?: string[];
}) {
  const [q, setQ] = useState('');
  const shown = members.filter((m) => !disabledIds.includes(m.id) && [m.full_name, m.student_id].some((x) => norm(x).includes(q.toLowerCase().trim())));
  const toggle = (id: string) => onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  return (
    <div className="ad-picker">
      <SearchInput value={q} onChange={setQ} placeholder="Search by name or NIM…" />
      <div className="ad-pick-list" role="group" aria-label="Members">
        {shown.length === 0 && <p className="ad-muted">No members found.</p>}
        {shown.map((m) => (
          <label key={m.id} className="ad-pick"><input type="checkbox" checked={selected.includes(m.id)} onChange={() => toggle(m.id)} />
            <span>{m.full_name}<small>{m.student_id || 'No NIM'}</small></span></label>
        ))}
      </div>
      <p className="ad-muted">{selected.length} selected</p>
    </div>
  );
}
