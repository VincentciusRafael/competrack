import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { listNotifications, markAllNotificationsRead, markNotification, errMsg } from '../lib/api';
import { daysBetween, daysLeftLabel, fmtDate, timeAgo, todayISO } from '../lib/format';
import type { AppNotification } from '../types';
import { Chip, useToast } from './ui';

const RANK = { critical: 4, urgent: 3, warning: 2, info: 1 } as const;
const TONE = { critical: 'bad', urgent: 'bad', warning: 'warn', info: 'info' } as const;
const staffed = (n: AppNotification) => (n.competitions?.registrations?.[0]?.count ?? 0) > 0;

/** Unread first, then urgency, then unstaffed ("no members") alerts, then nearest deadline. */
const order = (a: AppNotification, b: AppNotification) =>
  Number(a.is_read) - Number(b.is_read) || RANK[b.severity] - RANK[a.severity] ||
  Number(b.kind === 'no_members' && !staffed(b)) - Number(a.kind === 'no_members' && !staffed(a)) ||
  a.deadline_date.localeCompare(b.deadline_date);

export function NotificationBell() {
  const toast = useToast();
  const [items, setItems] = useState<AppNotification[]>([]);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  const load = useCallback(() => { listNotifications().then(setItems).catch(() => {}); }, []);
  useEffect(() => { load(); const t = setInterval(load, 60000); return () => clearInterval(t); }, [load]);
  useEffect(() => {
    if (!open) return;
    load();
    const out = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', out); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', out); document.removeEventListener('keydown', esc); };
  }, [open, load]);

  const unread = items.filter((n) => !n.is_read).length;
  const today = todayISO();
  const flip = async (n: AppNotification, read: boolean) => {
    try { await markNotification(n.id, read); setItems((l) => l.map((x) => (x.id === n.id ? { ...x, is_read: read } : x))); }
    catch (e) { toast.err(errMsg(e)); }
  };
  const readAll = async () => { try { await markAllNotificationsRead(); setItems((l) => l.map((x) => ({ ...x, is_read: true }))); toast.ok('All notifications marked as read.'); } catch (e) { toast.err(errMsg(e)); } };

  return (
    <div className="ad-bell" ref={box}>
      <button aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`} aria-expanded={open} onClick={() => setOpen((o) => !o)}>🔔{unread > 0 && <span className="ad-badge">{unread > 99 ? '99+' : unread}</span>}</button>
      {open && (
        <div className="ad-drop" role="region" aria-label="Notifications">
          <header><strong>Notifications</strong><button className="ad-btn sm" disabled={!unread} onClick={readAll}>Mark all read</button></header>
          {items.length === 0 && <p className="ad-muted" style={{ padding: 14 }}>No notifications yet. Reminders appear 14, 7, 3 and 1 days before a registration deadline.</p>}
          {[...items].sort(order).map((n) => {
            const days = daysBetween(today, n.deadline_date);
            const resolved = n.kind === 'no_members' && staffed(n);
            return (
              <div key={n.id} className={`ad-ni ${n.severity}${n.is_read ? '' : ' unread'}`}>
                <div className="row">
                  <span><Chip tone={TONE[n.severity]}>H-{n.milestone}</Chip> <Chip tone="mute">{n.severity.toUpperCase()}</Chip> {n.kind === 'no_members' && <Chip tone={resolved ? 'ok' : 'bad'}>{resolved ? 'Members assigned' : 'No members'}</Chip>}</span>
                  <small>{timeAgo(n.created_at)}</small>
                </div>
                <Link to={`/admin/competitions/${n.competition_id}`} onClick={() => { setOpen(false); if (!n.is_read) flip(n, true); }}>{n.competitions?.title ?? 'Competition'}</Link>
                <span>{n.message}</span>
                <small>Registration deadline: {fmtDate(n.deadline_date)} ({daysLeftLabel(days)})</small>
                <button className="lnk" onClick={() => flip(n, !n.is_read)}>{n.is_read ? 'Mark as unread' : 'Mark as read'}</button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
