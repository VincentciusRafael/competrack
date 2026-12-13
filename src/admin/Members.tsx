import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { createMember, deleteMember, errMsg, listMembers, listProgress, updateMember, type MemberInput } from '../lib/api';
import type { Member } from '../types';
import { Chip, ErrorBox, Field, Loading, Modal, SearchInput, norm, useConfirm, useData, useToast } from './ui';

export const emptyMember: MemberInput = { full_name: '', student_id: '' };

/** Add / edit dialog, shared with the member detail page. */
export function MemberForm({ initial, onClose, onSaved }: { initial?: Member; onClose(): void; onSaved(): void }) {
  const toast = useToast();
  const [m, setM] = useState<MemberInput>(initial ? { full_name: initial.full_name, student_id: initial.student_id ?? '' } : emptyMember);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = (k: keyof MemberInput, v: string) => setM((x) => ({ ...x, [k]: v }));
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!m.full_name?.trim()) return setErr('Full name or nickname is required.');
    const clean: MemberInput = { full_name: m.full_name.trim(), student_id: m.student_id?.trim() || null };
    setBusy(true); setErr('');
    try { if (initial) await updateMember(initial.id, clean); else await createMember(clean); toast.ok(initial ? 'Member updated.' : 'Member added.'); onSaved(); }
    catch (x) { setErr(errMsg(x)); } finally { setBusy(false); }
  };
  return (
    <Modal title={initial ? 'Edit member' : 'Add member'} onClose={onClose}>
      <form onSubmit={submit} noValidate>
        <div className="ad-form-row">
          <Field label="Full name / nickname *"><input autoFocus value={m.full_name ?? ''} onChange={(e) => set('full_name', e.target.value)} /></Field>
          <Field label="NIM" hint="Student identification number"><input value={m.student_id ?? ''} onChange={(e) => set('student_id', e.target.value)} /></Field>
        </div>
        {err && <p className="ad-err" role="alert">{err}</p>}
        <div className="ad-actions"><button type="button" className="ad-btn" onClick={onClose}>Cancel</button><button className="ad-btn pri" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button></div>
      </form>
    </Modal>
  );
}

export function Members() {
  const { data, error, reload } = useData(async () => { const [members, progress] = await Promise.all([listMembers(), listProgress()]); return { members, progress }; });
  const [q, setQ] = useState('');
  const [f, setF] = useState('all');
  const [form, setForm] = useState<Member | 'new' | null>(null);
  const confirm = useConfirm();
  const toast = useToast();
  if (error) return <ErrorBox error={error} retry={reload} />;
  if (!data) return <Loading />;
  const { members, progress } = data;
  const of = (id: string) => progress.filter((p) => p.member_id === id);
  const needle = q.toLowerCase().trim();
  const rows = members
    .filter((m) => !needle || [m.full_name, m.student_id].some((x) => norm(x).includes(needle)))
    .filter((m) => f === 'all' || (f === 'active' ? of(m.id).some((p) => p.status === 'active') : !of(m.id).some((p) => p.status === 'active')));

  const remove = async (m: Member) => {
    if (!(await confirm({ title: 'Delete member?', danger: true, confirmLabel: 'Delete', message: `${m.full_name} will be deleted together with ${of(m.id).length} competition registration(s) and their qualification history. This cannot be undone.` }))) return;
    try { await deleteMember(m.id); toast.ok('Member deleted.'); reload(); } catch (e) { toast.err(errMsg(e)); }
  };
  return (
    <>
      <h1 className="gt">Members</h1>
      <p className="ad-sub">Everyone who can be assigned to competitions.</p>
      <div className="ad-bar">
        <div className="grow"><SearchInput value={q} onChange={setQ} placeholder="Search by name or NIM…" /></div>
        <select value={f} onChange={(e) => setF(e.target.value)} aria-label="Filter members">
          <option value="all">All members</option><option value="active">Currently participating</option><option value="idle">Not currently participating</option>
        </select>
        <button className="ad-btn pri" onClick={() => setForm('new')}>+ Add member</button>
      </div>
      {rows.length === 0 ? <p className="ad-empty">{members.length ? 'No members match your search.' : 'No members yet. Add the first one.'}</p> : (
        <div className="ad-tbl-wrap"><table className="ad-tbl">
          <thead><tr><th>Name / nickname</th><th>NIM</th><th>Competitions</th><th /></tr></thead>
          <tbody>{rows.map((m) => { const p = of(m.id); const act = p.filter((x) => x.status === 'active').length; return (
            <tr key={m.id}>
              <td><Link to={`/admin/members/${m.id}`}><strong>{m.full_name}</strong></Link></td>
              <td>{m.student_id || '—'}</td>
              <td>{act > 0 && <Chip tone="warn">{act} current</Chip>} <span className="ad-muted">{p.length} total</span></td>
              <td className="act"><Link className="ad-btn sm" to={`/admin/members/${m.id}`}>View</Link><button className="ad-btn sm" onClick={() => setForm(m)}>Edit</button><button className="ad-btn sm danger" onClick={() => remove(m)}>Delete</button></td>
            </tr>); })}</tbody>
        </table></div>
      )}
      {form && <MemberForm initial={form === 'new' ? undefined : form} onClose={() => setForm(null)} onSaved={() => { setForm(null); reload(); }} />}
    </>
  );
}
