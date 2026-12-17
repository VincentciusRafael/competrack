const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** Business time zone; must match public.app_today() in the database. */
export const APP_TZ = 'Asia/Jakarta';

/** Today's calendar date (YYYY-MM-DD) in the business time zone. */
export const todayISO = (): string => new Intl.DateTimeFormat('en-CA', { timeZone: APP_TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

const parts = (iso: string) => { const [y, m, d] = iso.slice(0, 10).split('-').map(Number); return { y, m, d }; };
/** Whole days from a to b (both YYYY-MM-DD). */
export const daysBetween = (a: string, b: string): number => {
  const pa = parts(a), pb = parts(b);
  return Math.round((Date.UTC(pb.y, pb.m - 1, pb.d) - Date.UTC(pa.y, pa.m - 1, pa.d)) / 86400000);
};
export const fmtDate = (iso: string | null | undefined): string => { if (!iso) return '—'; const p = parts(iso); return `${p.d} ${MON[p.m - 1]} ${p.y}`; };
export const fmtRange = (a: string | null, b: string | null): string => {
  if (!a && !b) return 'Dates to be announced';
  if (!a || !b || a === b) return fmtDate(a || b);
  const pa = parts(a), pb = parts(b);
  if (pa.y === pb.y && pa.m === pb.m) return `${pa.d}–${pb.d} ${MON[pb.m - 1]} ${pb.y}`;
  if (pa.y === pb.y) return `${pa.d} ${MON[pa.m - 1]} – ${pb.d} ${MON[pb.m - 1]} ${pb.y}`;
  return `${fmtDate(a)} – ${fmtDate(b)}`;
};
export const fmtDateTime = (ts: string): string => new Date(ts).toLocaleString('en-GB', { timeZone: APP_TZ, day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
export const timeAgo = (ts: string): string => {
  const s = Math.max(0, (Date.now() - new Date(ts).getTime()) / 1000);
  if (s < 60) return 'just now'; if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`; if (s < 86400 * 30) return `${Math.floor(s / 86400)} d ago`;
  return fmtDate(ts.slice(0, 10));
};
export const daysLeftLabel = (d: number): string => (d < 0 ? `${-d} day${d === -1 ? '' : 's'} ago` : d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : `in ${d} days`);

/** Archived competitions are deleted 30 days after archived_at (matches the SQL job). */
export const ARCHIVE_RETENTION_DAYS = 30;
export const archiveExpiryDate = (archivedAt: string): string =>
  new Date(new Date(archivedAt).getTime() + ARCHIVE_RETENTION_DAYS * 86400000).toISOString().slice(0, 10);
export const archiveDaysLeft = (archivedAt: string): number =>
  Math.max(0, Math.ceil((new Date(archiveExpiryDate(archivedAt)).getTime() - Date.now()) / 86400000));
export const STATUS_LABEL = { pending: 'Pending', qualified: 'Qualified', not_qualified: 'Not qualified' } as const;
export const REG_LABEL = { active: 'In progress', eliminated: 'Not qualified', completed: 'Completed' } as const;
