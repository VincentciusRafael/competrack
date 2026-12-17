import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  addRegistrations, deleteCompetition, errMsg, getCompetition, listHistory, listMembers, listProgress, listResults,
  removeRegistration, restoreCompetition, setFinalResult, setQualification,
} from '../lib/api';
import { levelLabel } from '../lib/derive';
import { roundDates } from '../lib/derive';
import { archiveDaysLeft, archiveExpiryDate, daysBetween, daysLeftLabel, fmtDate, fmtDateTime, STATUS_LABEL, todayISO } from '../lib/format';
import type { CompetitionFull, HistoryRow, Member, Progress, QualStatus, Round, RoundResult } from '../types';
import { Chip, ErrorBox, Field, Loading, MemberPicker, Modal, QualChip, RegChip, useConfirm, useData, useToast } from './ui';

type Bundle = { c: CompetitionFull; members: Member[]; progress: Progress[]; results: RoundResult[]; history: HistoryRow[] };

export function CompetitionDetail() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();
  const { data, error, reload } = useData<Bundle>(async () => {
    const c = await getCompetition(id);
    if (!c) throw new Error('Competition not found');
    const [members, progress, results, history] = await Promise.all([listMembers(), listProgress(id), listResults(id), listHistory()]);
    return { c, members, progress, results, history };
  }, [id]);
  const [adding, setAdding] = useState(false);
  const [decide, setDecide] = useState<{ reg: Progress; round: Round; status: QualStatus; later: number } | null>(null);
  const [manageId, setManageId] = useState<string | null>(null);

  if (error) return <ErrorBox error={error} retry={reload} />;
  if (!data) return <Loading />;
  const { c, members, progress, results, history } = data;
  const manage = manageId ? progress.find((p) => p.registration_id === manageId) ?? null : null;
  const today = todayISO();
  const dl = daysBetween(today, c.registration_deadline);
  const byId = new Map(members.map((m) => [m.id, m]));
  const resOf = (regId: string, roundId: string) => results.find((r) => r.registration_id === regId && r.round_id === roundId);
  const rows = [...progress].sort((a, b) => (byId.get(a.member_id)?.full_name ?? '').localeCompare(byId.get(b.member_id)?.full_name ?? ''));
  const stat = (rid: string) => { const rs = results.filter((r) => r.round_id === rid); return { reached: rs.length, q: rs.filter((r) => r.status === 'qualified').length, p: rs.filter((r) => r.status === 'pending').length, n: rs.filter((r) => r.status === 'not_qualified').length }; };

  const run = async (fn: () => Promise<void>, okMsg: string) => { try { await fn(); toast.ok(okMsg); reload(); } catch (e) { toast.err(errMsg(e)); } };

  /** Changing a decision may remove later rounds: confirm first. Not-qualified needs a post-mortem note, so it opens the note dialog. */
  const requestChange = async (reg: Progress, round: Round, status: QualStatus) => {
    const cur = resOf(reg.registration_id, round.id);
    if (!cur || cur.status === status) return;
    const later = results.filter((r) => r.registration_id === reg.registration_id && (c.rounds.find((x) => x.id === r.round_id)?.round_order ?? 0) > round.round_order).length;
    if (status === 'not_qualified') return setDecide({ reg, round, status, later });
    if (later > 0) {
      if (!(await confirm({ title: 'Change this result?', confirmLabel: 'Change result', danger: true,
        message: `The member's progression will be recalculated: ${later} later round result(s) will be removed and kept in the history.` }))) return;
    }
    run(() => setQualification(reg.registration_id, round.id, status, null), `${byId.get(reg.member_id)?.full_name}: ${STATUS_LABEL[status]} in ${round.name}.`);
  };
  const removeMember = async (reg: Progress) => {
    const m = byId.get(reg.member_id);
    if (await confirm({ title: 'Remove member?', danger: true, confirmLabel: 'Remove', message: `${m?.full_name ?? 'This member'} will be removed from “${c.title}”. Their round results and qualification history for this competition will be deleted.` }))
      run(() => removeRegistration(reg.registration_id), 'Member removed.');
  };
  const del = async () => {
    if (!(await confirm({ title: 'Delete competition?', danger: true, confirmLabel: 'Delete', message: `“${c.title}” and all its rounds, registrations and results will be permanently deleted.` }))) return;
    try { await deleteCompetition(c.id); toast.ok('Competition deleted.'); nav('/admin/competitions'); } catch (e) { toast.err(errMsg(e)); }
  };

  return (
    <>
      <p className="ad-muted"><Link to="/admin/competitions">← All competitions</Link></p>
      <div className="ad-bar">
        <div className="grow"><h1 className="gt" style={{ margin: 0 }}>{c.title}</h1>
          <p className="ad-sub" style={{ margin: '4px 0 0' }}>{[c.organizer, c.category, c.level ? levelLabel(c) : ''].filter(Boolean).join(' · ')}</p></div>
        {c.archived_at && <button className="ad-btn" onClick={() => run(() => restoreCompetition(c.id), 'Competition restored to the active timeline.')}>Restore</button>}
        <Link className="ad-btn pri" to={`/admin/competitions/${c.id}/edit`}>Edit</Link>
        <button className="ad-btn danger" onClick={del}>Delete</button>
      </div>

      <div className="ad-grid ad-g2" style={{ marginBottom: 16 }}>
        <section className="ad-card">
          <h2>Overview</h2>
          <p style={{ marginTop: 0 }}>{c.description || <span className="ad-muted">No description.</span>}</p>
          <p>Registration deadline: <strong>{fmtDate(c.registration_deadline)}</strong> {dl >= 0 ? <Chip tone={dl <= 3 ? 'bad' : dl <= 14 ? 'warn' : 'mute'}>{daysLeftLabel(dl)}</Chip> : <Chip tone="mute">Closed</Chip>}</p>
          {c.archived_at && (
            <p className="ad-archive-note">
              <Chip tone="warn">Archived</Chip>{' '}
              {c.archive_reason === 'eliminated' ? 'All participants were eliminated.' : 'The competition timeline ended.'}{' '}
              It will be deleted automatically on <strong>{fmtDate(archiveExpiryDate(c.archived_at))}</strong> ({archiveDaysLeft(c.archived_at)} day(s) left).
            </p>
          )}
          {c.links.length > 0 && <div className="lk" style={{ marginTop: 8 }}>{c.links.map((l) => <a key={l.id} href={l.url} target="_blank" rel="noopener noreferrer">{l.label}</a>)}</div>}
        </section>
        <section className="ad-card">
          <h2>Round timeline</h2>
          {c.rounds.length === 0 ? <p className="ad-muted">No rounds yet. <Link to={`/admin/competitions/${c.id}/edit`}>Add rounds</Link></p> : (
            <ol className="ad-tl">{c.rounds.map((r) => { const s = stat(r.id); return (
              <li key={r.id} className={s.n && !s.q && !s.p ? 'n' : s.reached && !s.p ? 'q' : s.p ? 'p' : ''}>
                <strong>{r.name}</strong> <small style={{ display: 'inline' }}>· {roundDates(r)}</small>
                {r.description && <small>{r.description}</small>}
                <small>{s.reached} reached · {s.q} qualified · {s.p} pending · {s.n} not qualified</small>
              </li>); })}</ol>
          )}
        </section>
      </div>

      <section className="ad-card">
        <div className="ad-bar" style={{ marginBottom: 10 }}>
          <h2 style={{ margin: 0 }} className="grow">Participants &amp; progression ({rows.length})</h2>
          <button className="ad-btn pri sm" onClick={() => setAdding(true)}>+ Add members</button>
        </div>
        {rows.length === 0 ? <p className="ad-muted">No members are assigned to this competition yet.</p> : (
          <div className="ad-tbl-wrap"><table className="ad-tbl">
            <thead><tr><th>Member</th><th>Status</th>{c.rounds.map((r) => <th key={r.id}>{r.name}</th>)}<th /></tr></thead>
            <tbody>{rows.map((p) => { const m = byId.get(p.member_id); return (
              <tr key={p.registration_id}>
                <td><Link to={`/admin/members/${p.member_id}`}><strong>{m?.full_name ?? 'Member'}</strong></Link>{p.final_result && <small>🏆 {p.final_result}</small>}</td>
                <td><RegChip s={p.status} /><small>{p.current_round_name ? `at ${p.current_round_name}` : ''}</small></td>
                {c.rounds.map((r) => { const res = resOf(p.registration_id, r.id); return (
                  <td key={r.id}>{!res ? <span className="ad-muted">—</span> : r.is_registration ? <Chip tone="ok">Registered</Chip> : (
                    <select value={res.status} aria-label={`${m?.full_name} – ${r.name}`} onChange={(e) => requestChange(p, r, e.target.value as QualStatus)}>
                      <option value="pending">Pending</option><option value="qualified">Qualified</option><option value="not_qualified">Not qualified</option>
                    </select>)}</td>); })}
                <td className="act"><button className="ad-btn sm" onClick={() => setManageId(p.registration_id)}>Details</button><button className="ad-btn sm danger" onClick={() => removeMember(p)}>Remove</button></td>
              </tr>); })}</tbody>
          </table></div>
        )}
        <p className="ad-muted">Rounds after a “Not qualified” result are never shown or activated for that member.</p>
      </section>

      {adding && (
        <AddMembers members={members} taken={progress.map((p) => p.member_id)} onClose={() => setAdding(false)}
          onSave={(ids) => { setAdding(false); run(() => addRegistrations(c.id, ids), `${ids.length} member(s) added.`); }} />
      )}
      {decide && (
        <Modal title="Not qualified — evaluation note" onClose={() => setDecide(null)} small>
          <DecisionForm name={byId.get(decide.reg.member_id)?.full_name ?? ''} round={decide.round.name} later={decide.later}
            initial={resOf(decide.reg.registration_id, decide.round.id)?.note ?? ''}
            onCancel={() => setDecide(null)}
            onSave={(note) => { const d = decide; setDecide(null); run(() => setQualification(d.reg.registration_id, d.round.id, 'not_qualified', note), 'Result saved. Progression stopped for this member.'); }} />
        </Modal>
      )}
      {manage && (
        <Modal title={`${byId.get(manage.member_id)?.full_name ?? 'Member'} — ${c.title}`} onClose={() => setManageId(null)} wide>
          <ManagePanel reg={manage} c={c} results={results.filter((r) => r.registration_id === manage.registration_id)} history={history.filter((h) => h.registration_id === manage.registration_id)}
            onDecide={(round, status) => { setManageId(null); requestChange(manage, round, status); }}
            onFinal={(v) => run(() => setFinalResult(manage.registration_id, v), 'Final result saved.')} />
        </Modal>
      )}
    </>
  );
}

function AddMembers({ members, taken, onClose, onSave }: { members: Member[]; taken: string[]; onClose(): void; onSave(ids: string[]): void }) {
  const [sel, setSel] = useState<string[]>([]);
  return (
    <Modal title="Add members" onClose={onClose}>
      {members.filter((m) => !taken.includes(m.id)).length === 0 ? <p className="ad-muted">All members are already in this competition. <Link to="/admin/members">Add more members</Link>.</p> :
        <MemberPicker members={members} selected={sel} onChange={setSel} disabledIds={taken} />}
      <div className="ad-actions"><button className="ad-btn" onClick={onClose}>Cancel</button><button className="ad-btn pri" disabled={!sel.length} onClick={() => onSave(sel)}>Add {sel.length || ''} member(s)</button></div>
    </Modal>
  );
}

function DecisionForm({ name, round, later, initial, onSave, onCancel }: { name: string; round: string; later: number; initial: string; onSave(note: string): void; onCancel(): void }) {
  const [note, setNote] = useState(initial);
  return (
    <>
      <p className="ad-msg">{name} will not continue after <strong>{round}</strong>. Later rounds will not be shown or activated for them.{later > 0 ? ` ${later} existing later round result(s) will be removed (the qualification history keeps a record).` : ''}</p>
      <Field label="Post-mortem / evaluation note *" hint="Required. Shown on the public competition card once nobody is left in the competition."><textarea value={note} rows={4} onChange={(e) => setNote(e.target.value)} autoFocus /></Field>
      <div className="ad-actions"><button className="ad-btn" onClick={onCancel}>Cancel</button><button className="ad-btn danger" disabled={!note.trim()} onClick={() => onSave(note.trim())}>Mark not qualified</button></div>
    </>
  );
}

function ManagePanel({ reg, c, results, history, onDecide, onFinal }: {
  reg: Progress; c: CompetitionFull; results: RoundResult[]; history: HistoryRow[]; onDecide(r: Round, s: QualStatus): void; onFinal(v: string): void;
}) {
  const [fin, setFin] = useState(reg.final_result ?? '');
  const reached = c.rounds.filter((r) => results.some((x) => x.round_id === r.id));
  return (
    <>
      <p><RegChip s={reg.status} /> {reg.current_round_name && <span className="ad-muted">Current round: {reg.current_round_name}</span>}</p>
      <h2>Rounds reached</h2>
      <ul className="ad-list">{reached.map((r) => { const res = results.find((x) => x.round_id === r.id)!; return (
        <li key={r.id}><span><strong>{r.name}</strong> <small className="ad-muted">{roundDates(r)}</small>{res.note && <small className="ad-muted" style={{ display: 'block' }}>Note: {res.note}</small>}</span>
          <span>{r.is_registration ? <Chip tone="ok">Registered</Chip> : <>
            <QualChip s={res.status} /> {(['qualified', 'pending', 'not_qualified'] as const).filter((s) => s !== res.status).map((s) => <button key={s} className="ad-btn sm" onClick={() => onDecide(r, s)}>{STATUS_LABEL[s]}</button>)}</>}</span></li>); })}</ul>
      {c.rounds.length > reached.length && reg.status === 'eliminated' && <p className="ad-muted">{c.rounds.length - reached.length} later round(s) are not applicable because the member did not qualify.</p>}
      {reg.status === 'completed' && (
        <div className="ad-bar"><div className="grow"><Field label="Final result"><input value={fin} onChange={(e) => setFin(e.target.value)} placeholder="e.g. 1st Runner-Up" /></Field></div>
          <button className="ad-btn pri" onClick={() => onFinal(fin)}>Save result</button></div>)}
      <h2 style={{ marginTop: 18 }}>Qualification history</h2>
      {history.length === 0 ? <p className="ad-muted">No history yet.</p> : (
        <ul className="ad-tl">{history.map((h) => (
          <li key={h.id} className={h.new_status === 'qualified' ? 'q' : h.new_status === 'not_qualified' ? 'n' : 'p'}>
            <strong>{h.round_name}:</strong> {h.old_status ? STATUS_LABEL[h.old_status] : 'not reached'} → {h.new_status ? STATUS_LABEL[h.new_status] : 'removed'}
            {h.note && <small>{h.note}</small>}<small>{fmtDateTime(h.changed_at)}</small></li>))}</ul>
      )}
    </>
  );
}
