import { useState } from 'react';
import { Link } from 'react-router-dom';
import { deleteCompetition, errMsg, listCompetitions, restoreCompetition } from '../lib/api';
import { isActive, levelLabel } from '../lib/derive';
import { archiveDaysLeft, daysBetween, daysLeftLabel, fmtDate, todayISO } from '../lib/format';
import { LEVEL_KEYS, LEVELS } from '../tokens';
import { Chip, ErrorBox, Loading, SearchInput, norm, useConfirm, useData, useToast } from './ui';

export function Competitions() {
  const { data, error, reload } = useData(listCompetitions);
  const [q, setQ] = useState('');
  const [state, setState] = useState('all');
  const [level, setLevel] = useState('all');
  const confirm = useConfirm();
  const toast = useToast();
  if (error) return <ErrorBox error={error} retry={reload} />;
  if (!data) return <Loading />;
  const today = todayISO();
  const needle = q.toLowerCase().trim();
  const rows = data
    .filter((c) => !needle || [c.title, c.organizer, c.category, c.description, c.level].some((x) => norm(x).includes(needle)))
    .filter((c) => {
      const isArchived = !!c.archived_at;
      if (state === 'archived') return isArchived;
      if (state === 'all') return true;
      // Archived rows belong to the archive filter only, never to the live views.
      if (isArchived) return false;
      if (state === 'active') return isActive(c, today);
      if (state === 'ended') return !isActive(c, today);
      return c.registrations.length === 0;
    })
    .filter((c) => level === 'all' || c.level === level)
    .sort((a, b) => b.registration_deadline.localeCompare(a.registration_deadline));

  const restore = async (id: string, title: string) => {
    try { await restoreCompetition(id); toast.ok(`“${title}” restored to the active timeline.`); reload(); } catch (e) { toast.err(errMsg(e)); }
  };

  const remove = async (id: string, title: string) => {
    const c = data.find((x) => x.id === id)!;
    const ok = await confirm({ title: 'Delete competition?', danger: true, confirmLabel: 'Delete',
      message: <>“{title}” will be permanently deleted with its {c.rounds.length} round(s), {c.registrations.length} registration(s), qualification results and notifications. This cannot be undone.</> });
    if (!ok) return;
    try { await deleteCompetition(id); toast.ok('Competition deleted.'); reload(); } catch (e) { toast.err(errMsg(e)); }
  };

  return (
    <>
      <h1 className="gt">Competitions</h1>
      <p className="ad-sub">Create, edit and track every competition, its rounds and its participants.</p>
      <div className="ad-bar">
        <div className="grow"><SearchInput value={q} onChange={setQ} placeholder="Search by name, organizer, category…" /></div>
        <select value={state} onChange={(e) => setState(e.target.value)} aria-label="Filter by status">
          <option value="all">All competitions</option><option value="active">Active</option><option value="ended">Ended</option><option value="archived">Archived</option><option value="empty">Without members</option>
        </select>
        <select value={level} onChange={(e) => setLevel(e.target.value)} aria-label="Filter by level">
          <option value="all">All levels</option>{LEVEL_KEYS.map((k) => <option key={k} value={k}>{LEVELS[k].label}</option>)}
        </select>
        <Link className="ad-btn pri" to="/admin/competitions/new">+ New competition</Link>
      </div>
      {rows.length === 0 ? <p className="ad-empty">{data.length ? 'No competitions match your search.' : 'No competitions yet. Create the first one.'}</p> : (
        <div className="ad-tbl-wrap"><table className="ad-tbl">
          <thead><tr><th>Competition</th><th>Level</th><th>Registration deadline</th><th>Rounds</th><th>Members</th><th /></tr></thead>
          <tbody>{rows.map((c) => {
            const d = daysBetween(today, c.registration_deadline);
            return (
              <tr key={c.id}>
                <td>
                  <Link to={`/admin/competitions/${c.id}`}><strong>{c.title}</strong></Link>
                  <small>{[c.organizer, c.category].filter(Boolean).join(' · ')}</small>
                  {c.archived_at && <small className="ad-archived">Archived {fmtDate(c.archived_at.slice(0, 10))} · auto-deletes in {archiveDaysLeft(c.archived_at)} day(s)</small>}
                </td>
                <td>{levelLabel(c)}</td>
                <td>{fmtDate(c.registration_deadline)} {d >= 0 && <Chip tone={d <= 3 ? 'bad' : d <= 14 ? 'warn' : 'mute'}>{daysLeftLabel(d)}</Chip>}</td>
                <td>{c.rounds.length}</td>
                <td>{c.registrations.length === 0 ? <Chip tone="bad">None</Chip> : c.registrations.length}</td>
                <td className="act">
                  <Link className="ad-btn sm" to={`/admin/competitions/${c.id}`}>View</Link>
                  <Link className="ad-btn sm" to={`/admin/competitions/${c.id}/edit`}>Edit</Link>
                  {c.archived_at && <button className="ad-btn sm" onClick={() => restore(c.id, c.title)}>Restore</button>}
                  <button className="ad-btn sm danger" onClick={() => remove(c.id, c.title)}>Delete</button>
                </td>
              </tr>
            );
          })}</tbody>
        </table></div>
      )}
    </>
  );
}
