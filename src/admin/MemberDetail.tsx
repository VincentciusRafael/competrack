import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { deleteMember, errMsg, getMember, listCompetitions, listHistory, listProgress, listResults } from '../lib/api';
import { levelLabel, roundDates } from '../lib/derive';
import { daysBetween, daysLeftLabel, fmtDate, fmtDateTime, fmtRange, STATUS_LABEL, todayISO } from '../lib/format';
import { Chip, ErrorBox, Loading, QualChip, RegChip, useConfirm, useData, useToast } from './ui';
import { MemberForm } from './Members';

export function MemberDetail() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const confirm = useConfirm();
  const toast = useToast();
  const [edit, setEdit] = useState(false);
  const { data, error, reload } = useData(async () => {
    const m = await getMember(id);
    if (!m) throw new Error('Member not found');
    const [competitions, allProgress, results, history] = await Promise.all([listCompetitions(), listProgress(), listResults(), listHistory()]);
    return { m, competitions, progress: allProgress.filter((p) => p.member_id === id), results, history };
  }, [id]);
  if (error) return <ErrorBox error={error} retry={reload} />;
  if (!data) return <Loading />;
  const { m, competitions, progress, results, history } = data;
  const today = todayISO();
  const comp = (cid: string) => competitions.find((c) => c.id === cid);
  const current = progress.filter((p) => p.status === 'active');
  const past = progress.filter((p) => p.status !== 'active');

  const remove = async () => {
    if (!(await confirm({ title: 'Delete member?', danger: true, confirmLabel: 'Delete', message: `${m.full_name} and all ${progress.length} competition registration(s) with their history will be deleted.` }))) return;
    try { await deleteMember(m.id); toast.ok('Member deleted.'); nav('/admin/members'); } catch (e) { toast.err(errMsg(e)); }
  };

  return (
    <>
      <p className="ad-muted"><Link to="/admin/members">← All members</Link></p>
      <div className="ad-bar"><div className="grow"><h1 className="gt" style={{ margin: 0 }}>{m.full_name}</h1></div>
        <button className="ad-btn pri" onClick={() => setEdit(true)}>Edit</button><button className="ad-btn danger" onClick={remove}>Delete</button></div>

      <section className="ad-card" style={{ margin: '16px 0' }}>
        <h2>Member information</h2>
        <div className="ad-form-row">
          {([['Full name / nickname', m.full_name], ['NIM', m.student_id]] as [string, string | null][]).map(([k, v]) => (
            <p key={k} style={{ margin: '0 0 8px' }}><span className="ad-muted">{k}</span><br />{v || '—'}</p>))}
        </div>
        <p className="ad-muted">{progress.length} competition(s) in total · {current.length} current · {past.length} finished</p>
      </section>

      <section style={{ marginBottom: 20 }}>
        <h2>Current competitions</h2>
        {current.length === 0 ? <p className="ad-card ad-muted">Not participating in any competition right now.</p> : (
          <div className="ad-grid ad-g2">{current.map((p) => {
            const c = comp(p.competition_id); if (!c) return null;
            const round = c.rounds.find((r) => r.id === p.current_round_id);
            const next = c.rounds.filter((r) => !r.is_registration && r.start_date && r.start_date >= today && r.round_order > (round?.round_order ?? 0)).slice(0, 1)[0];
            const dl = daysBetween(today, c.registration_deadline);
            return (
              <div className="ad-card" key={p.registration_id}>
                <p style={{ margin: 0 }}><Link to={`/admin/competitions/${c.id}`}><strong>{c.title}</strong></Link> <span className="ad-muted">{levelLabel(c) !== '—' ? levelLabel(c) : ''}</span></p>
                <p style={{ margin: '8px 0' }}><RegChip s={p.status} /> Current round: <strong>{p.current_round_name ?? 'Registered'}</strong> {p.current_round_status && <QualChip s={p.current_round_status} />}</p>
                <ul className="ad-list">
                  {round && <li><span>This round</span><span>{roundDates(round)}</span></li>}
                  {next && <li><span>Next: {next.name}</span><span>{roundDates(next)}</span></li>}
                  <li><span>Registration deadline</span><span>{fmtDate(c.registration_deadline)} {dl >= 0 && <Chip tone={dl <= 3 ? 'bad' : dl <= 14 ? 'warn' : 'mute'}>{daysLeftLabel(dl)}</Chip>}</span></li>
                </ul>
              </div>);
          })}</div>
        )}
      </section>

      <section>
        <h2>Competition history</h2>
        {past.length === 0 ? <p className="ad-card ad-muted">No finished competitions yet.</p> : (
          <div className="ad-grid">{past.map((p) => {
            const c = comp(p.competition_id); if (!c) return null;
            const hs = history.filter((h) => h.registration_id === p.registration_id).sort((a, b) => a.changed_at.localeCompare(b.changed_at));
            const start = c.rounds.map((r) => r.start_date).filter(Boolean).sort()[0] ?? null;
            const end = c.rounds.map((r) => r.end_date).filter(Boolean).sort().slice(-1)[0] ?? null;
            const reached = results.filter((r) => r.registration_id === p.registration_id).length;
            return (
              <div className="ad-card" key={p.registration_id}>
                <div className="ad-bar" style={{ marginBottom: 6 }}>
                  <div className="grow"><Link to={`/admin/competitions/${c.id}`}><strong>{c.title}</strong></Link><br /><small className="ad-muted">{fmtRange(start, end)} · registered {fmtDate(p.registered_at.slice(0, 10))}</small></div>
                  <RegChip s={p.status} />{p.final_result && <Chip tone="ok">🏆 {p.final_result}</Chip>}
                </div>
                <p className="ad-muted" style={{ margin: '0 0 6px' }}>{p.status === 'eliminated' ? `Stopped at ${p.current_round_name}` : `Completed all rounds (${p.current_round_name})`} · reached {reached} of {c.rounds.length} round(s)</p>
                <details className="ad-d"><summary>Qualification history ({hs.length})</summary>
                  <ul className="ad-tl" style={{ marginTop: 8 }}>{hs.map((h) => (
                    <li key={h.id} className={h.new_status === 'qualified' ? 'q' : h.new_status === 'not_qualified' ? 'n' : 'p'}>
                      <strong>{h.round_name}:</strong> {h.old_status ? STATUS_LABEL[h.old_status] : 'not reached'} → {h.new_status ? STATUS_LABEL[h.new_status] : 'removed'}
                      {h.note && <small>{h.note}</small>}<small>{fmtDateTime(h.changed_at)}</small></li>))}</ul>
                </details>
              </div>);
          })}</div>
        )}
        {current.length > 0 && <p className="ad-muted">Competitions in progress appear above; they move here once finished or when the member does not qualify.</p>}
      </section>
      {edit && <MemberForm initial={m} onClose={() => setEdit(false)} onSaved={() => { setEdit(false); reload(); }} />}
    </>
  );
}
