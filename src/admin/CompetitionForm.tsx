import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { errMsg, getCompetition, listMembers, saveCompetition, type SavePayload } from '../lib/api';
import { autoLines } from '../lib/derive';
import { todayISO } from '../lib/format';
import { LEVELS, LEVEL_KEYS, ROUND_PRESETS } from '../tokens';
import type { Level } from '../types';
import { ErrorBox, Field, Loading, MemberPicker, useConfirm, useData, useToast } from './ui';

interface RoundDraft { id: string | null; key: number; name: string; is_registration: boolean; start_date: string; end_date: string; description: string; tasks: { label: string; done: boolean }[] }
interface Draft {
  title: string; organizer: string; category: string; level: '' | Level; description: string; registration_deadline: string;
  ratio: '1:1' | '3:4' | '4:3'; poster_url: string; poster_lines: string; poster_color_a: string; poster_color_b: string; poster_tag: string;
  links: { label: string; url: string }[]; rounds: RoundDraft[]; member_ids: string[];
}
let keySeq = 1;
const newRound = (name: string, reg = false): RoundDraft => ({ id: null, key: keySeq++, name, is_registration: reg, start_date: '', end_date: '', description: '', tasks: [] });
const blank = (): Draft => ({
  title: '', organizer: '', category: '', level: '', description: '', registration_deadline: '', ratio: '3:4', poster_url: '', poster_lines: '',
  poster_color_a: '#4b0f8a', poster_color_b: '#260849', poster_tag: '', links: [],
  rounds: [newRound('Registration', true), newRound('Preliminary Round'), newRound('Final')], member_ids: [],
});
const isUrl = (u: string) => /^https?:\/\/\S+$/i.test(u.trim());

export function CompetitionForm() {
  const { id } = useParams();
  const editing = !!id;
  const nav = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();
  const [d, setD] = useState<Draft | null>(editing ? null : blank());
  const [orig, setOrig] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const members = useData(listMembers);
  const loaded = useData(async () => { if (!id) return null; const c = await getCompetition(id); if (!c) throw new Error('Competition not found'); return c; }, [id]);

  useEffect(() => {
    if (!id) {
      setD(blank());
      setOrig([]);
      setErrors([]);
    } else {
      setD(null);
      setErrors([]);
    }
  }, [id]);

  useEffect(() => {
    const c = loaded.data;
    if (!editing || !c) return;
    setOrig(c.registrations.map((r) => r.member_id));
    setD({
      title: c.title, organizer: c.organizer, category: c.category, level: c.level ?? '', description: c.description,
      registration_deadline: c.registration_deadline, ratio: c.ratio, poster_url: c.poster_url ?? '', poster_lines: c.poster_lines.join('\n'),
      poster_color_a: c.poster_color_a, poster_color_b: c.poster_color_b, poster_tag: c.poster_tag,
      links: c.links.map((l) => ({ label: l.label, url: l.url })),
      rounds: c.rounds.map((r) => ({ id: r.id, key: keySeq++, name: r.name, is_registration: r.is_registration, start_date: r.start_date ?? '', end_date: r.end_date ?? '', description: r.description, tasks: (r.round_tasks ?? []).map((t) => ({ label: t.label, done: t.done })) })),
      member_ids: c.registrations.map((r) => r.member_id),
    });
  }, [loaded.data, editing]);

  if (loaded.error) return <ErrorBox error={loaded.error} retry={loaded.reload} />;
  if (!d) return <Loading />;

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => (x ? { ...x, [k]: v } : x));
  const setRound = (key: number, patch: Partial<RoundDraft>) => set('rounds', d.rounds.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const move = (i: number, dir: -1 | 1) => { const a = [...d.rounds]; const j = i + dir; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; set('rounds', a); };
  const hasReg = d.rounds.some((r) => r.is_registration);

  const validate = (): string[] => {
    const e: string[] = [];
    if (!d.title.trim()) e.push('Competition name is required.');
    if (!d.registration_deadline) e.push('Registration deadline is required.');
    if (d.poster_url.trim() && !isUrl(d.poster_url)) e.push('Poster image URL must start with http:// or https://.');
    d.links.forEach((l, i) => { if (l.url.trim() && !isUrl(l.url)) e.push(`Link ${i + 1}: URL must start with http:// or https://.`); });
    if (d.rounds.filter((r) => r.is_registration).length > 1) e.push('Only one round can be the registration round.');
    d.rounds.forEach((r, i) => {
      if (!r.name.trim()) e.push(`Round ${i + 1}: name is required.`);
      if (r.start_date && r.end_date && r.end_date < r.start_date && !r.is_registration) e.push(`Round “${r.name || i + 1}”: end date is before the start date.`);
      if (r.is_registration && r.start_date && d.registration_deadline && r.start_date > d.registration_deadline) e.push(`Registration round starts after the registration deadline.`);
    });
    return e;
  };

  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    const e = validate(); setErrors(e);
    if (e.length) { toast.err(e[0]); window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    const removed = orig.filter((m) => !d.member_ids.includes(m));
    if (removed.length && !(await confirm({ title: 'Remove members?', danger: true, confirmLabel: 'Save and remove',
      message: `${removed.length} member(s) will be removed from this competition. Their round results and qualification history in this competition will be deleted.` }))) return;
    const lines = d.poster_lines.split('\n').map((s) => s.trim()).filter(Boolean);
    const year = (d.rounds.find((r) => r.start_date)?.start_date || d.registration_deadline || todayISO()).slice(0, 4);
    const payload: SavePayload = {
      id: id ?? null,
      competition: {
        title: d.title.trim(), organizer: d.organizer.trim(), category: d.category.trim(), level: d.level || null, description: d.description.trim(),
        ratio: d.ratio, registration_deadline: d.registration_deadline, poster_url: d.poster_url.trim() || null,
        poster_lines: lines.length ? lines : autoLines(d.title), poster_color_a: d.poster_color_a, poster_color_b: d.poster_color_b,
        poster_tag: d.poster_tag.trim() || `${d.level ? LEVELS[d.level].label.toUpperCase() + ' ' : ''}${year}`,
      },
      links: d.links.filter((l) => l.url.trim()).map((l) => ({ label: l.label.trim(), url: l.url.trim() })),
      rounds: d.rounds.map((r) => ({ id: r.id, name: r.name.trim(), is_registration: r.is_registration, start_date: r.start_date || null, end_date: r.is_registration ? d.registration_deadline : r.end_date || null, description: r.description.trim(), tasks: r.tasks.filter((t) => t.label.trim()) })),
      member_ids: d.member_ids,
    };
    setBusy(true);
    try { const cid = await saveCompetition(payload); toast.ok(editing ? 'Competition updated.' : 'Competition created.'); nav(`/admin/competitions/${cid}`); }
    catch (x) { toast.err(errMsg(x)); }
    finally { setBusy(false); }
  };

  return (
    <form onSubmit={submit} noValidate>
      <h1 className="gt">{editing ? 'Edit competition' : 'New competition'}</h1>
      <p className="ad-sub">All changes are saved to Supabase when you press Save.</p>
      {errors.length > 0 && <div className="ad-card warn" role="alert" style={{ marginBottom: 16 }}><ul style={{ margin: 0, paddingLeft: 18 }}>{errors.map((x) => <li key={x}>{x}</li>)}</ul></div>}

      <section className="ad-card" style={{ marginBottom: 16 }}>
        <h2>Details</h2>
        <Field label="Competition name *"><input value={d.title} onChange={(e) => set('title', e.target.value)} maxLength={200} /></Field>
        <div className="ad-form-row">
          <Field label="Organizer"><input value={d.organizer} onChange={(e) => set('organizer', e.target.value)} /></Field>
          <Field label="Category"><input value={d.category} onChange={(e) => set('category', e.target.value)} placeholder="e.g. Hackathon" /></Field>
          <Field label="Level"><select value={d.level} onChange={(e) => set('level', e.target.value as Draft['level'])}><option value="">No level</option>{LEVEL_KEYS.map((k) => <option key={k} value={k}>{LEVELS[k].label}</option>)}</select></Field>
          <Field label="Registration deadline *" hint="Reminders go out 14, 7, 3 and 1 days before this date."><input type="date" value={d.registration_deadline} onChange={(e) => set('registration_deadline', e.target.value)} /></Field>
        </div>
        <Field label="Description"><textarea value={d.description} onChange={(e) => set('description', e.target.value)} rows={4} /></Field>
        <details className="ad-d"><summary>Poster appearance (optional)</summary>
          <div className="ad-form-row" style={{ marginTop: 10 }}>
            <Field label="Aspect ratio"><select value={d.ratio} onChange={(e) => set('ratio', e.target.value as Draft['ratio'])}><option>1:1</option><option>3:4</option><option>4:3</option></select></Field>
            <Field label="Poster tag" hint="Small text on top of the poster"><input value={d.poster_tag} onChange={(e) => set('poster_tag', e.target.value)} /></Field>
            <Field label="Colour 1"><input type="color" value={d.poster_color_a} onChange={(e) => set('poster_color_a', e.target.value)} /></Field>
            <Field label="Colour 2"><input type="color" value={d.poster_color_b} onChange={(e) => set('poster_color_b', e.target.value)} /></Field>
          </div>
          <Field label="Poster lines (one per line)" hint="Leave empty to use the competition name"><textarea rows={3} value={d.poster_lines} onChange={(e) => set('poster_lines', e.target.value)} /></Field>
          <Field label="Or use your own poster image URL"><input value={d.poster_url} onChange={(e) => set('poster_url', e.target.value)} placeholder="https://…" /></Field>
        </details>
      </section>

      <section className="ad-card" style={{ marginBottom: 16 }}>
        <h2>Links</h2>
        {d.links.map((l, i) => (
          <div className="ad-task" key={i}>
            <input placeholder="Label" value={l.label} onChange={(e) => set('links', d.links.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} style={{ maxWidth: 200 }} />
            <input placeholder="https://…" value={l.url} onChange={(e) => set('links', d.links.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)))} />
            <button type="button" className="ad-btn sm danger" onClick={() => set('links', d.links.filter((_, j) => j !== i))}>Remove</button>
          </div>
        ))}
        <button type="button" className="ad-btn sm" onClick={() => set('links', [...d.links, { label: '', url: '' }])}>+ Add link</button>
      </section>

      <section className="ad-card" style={{ marginBottom: 16 }}>
        <h2>Rounds &amp; timeline</h2>
        <p className="ad-muted" style={{ marginTop: -8, marginBottom: 12 }}>Rounds run in the order shown. A member who qualifies in a round automatically continues to the next one; a member who does not qualify stops there.</p>
        {d.rounds.map((r, i) => (
          <div className="ad-round" key={r.key}>
            <div className="ad-bar" style={{ marginBottom: 8 }}>
              <strong>{i + 1}.</strong>
              <input list="round-presets" value={r.name} onChange={(e) => setRound(r.key, { name: e.target.value })} placeholder="Round name" style={{ maxWidth: 260 }} aria-label={`Round ${i + 1} name`} />
              <label style={{ fontSize: 12.5, display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={r.is_registration} disabled={!r.is_registration && hasReg} onChange={(e) => setRound(r.key, { is_registration: e.target.checked })} />Registration round</label>
              <span className="tools" style={{ marginLeft: 'auto' }}>
                <button type="button" className="ad-btn sm" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move up">↑</button>
                <button type="button" className="ad-btn sm" onClick={() => move(i, 1)} disabled={i === d.rounds.length - 1} aria-label="Move down">↓</button>
                <button type="button" className="ad-btn sm danger" onClick={() => set('rounds', d.rounds.filter((x) => x.key !== r.key))}>Remove</button>
              </span>
            </div>
            <div className="ad-form-row">
              <Field label="Start date"><input type="date" value={r.start_date} onChange={(e) => setRound(r.key, { start_date: e.target.value })} /></Field>
              <Field label="End date" hint={r.is_registration ? 'Always equals the registration deadline' : undefined}>
                <input type="date" value={r.is_registration ? d.registration_deadline : r.end_date} disabled={r.is_registration} onChange={(e) => setRound(r.key, { end_date: e.target.value })} /></Field>
            </div>
            <Field label="Round information"><textarea rows={2} value={r.description} onChange={(e) => setRound(r.key, { description: e.target.value })} /></Field>
            <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 6 }}>Checklist</div>
            {r.tasks.map((t, j) => (
              <div className="ad-task" key={j}>
                <input type="checkbox" checked={t.done} onChange={(e) => setRound(r.key, { tasks: r.tasks.map((x, k) => (k === j ? { ...x, done: e.target.checked } : x)) })} aria-label="Done" />
                <input value={t.label} placeholder="Task" onChange={(e) => setRound(r.key, { tasks: r.tasks.map((x, k) => (k === j ? { ...x, label: e.target.value } : x)) })} />
                <button type="button" className="ad-btn sm danger" onClick={() => setRound(r.key, { tasks: r.tasks.filter((_, k) => k !== j) })} aria-label="Remove task">×</button>
              </div>
            ))}
            <button type="button" className="ad-btn sm" onClick={() => setRound(r.key, { tasks: [...r.tasks, { label: '', done: false }] })}>+ Add task</button>
          </div>
        ))}
        <datalist id="round-presets">{['Registration', ...ROUND_PRESETS].map((p) => <option key={p} value={p} />)}</datalist>
        <div className="ad-bar" style={{ marginBottom: 0 }}>
          <select aria-label="Add a round" value="" onChange={(e) => { const v = e.target.value; if (!v) return; set('rounds', [...d.rounds, v === '__reg' ? newRound('Registration', true) : newRound(v === '__custom' ? '' : v)]); }}>
            <option value="">+ Add round…</option>
            {!hasReg && <option value="__reg">Registration</option>}
            {ROUND_PRESETS.map((p) => <option key={p} value={p}>{p}</option>)}
            <option value="__custom">Custom round</option>
          </select>
        </div>
      </section>

      <section className="ad-card" style={{ marginBottom: 16 }}>
        <h2>Members</h2>
        <p className="ad-muted" style={{ marginTop: -8 }}>Select who takes part. Unticking a member removes them from this competition.</p>
        {members.error ? <ErrorBox error={members.error} retry={members.reload} /> : !members.data ? <Loading /> : (
          members.data.length === 0 ? <p className="ad-muted">There are no members yet. <Link to="/admin/members">Add members</Link> first.</p> :
            <MemberPicker members={members.data} selected={d.member_ids} onChange={(ids) => set('member_ids', ids)} />
        )}
      </section>

      <div className="ad-actions" style={{ justifyContent: 'flex-start' }}>
        <button className="ad-btn pri" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save competition'}</button>
        <Link className="ad-btn" to={editing ? `/admin/competitions/${id}` : '/admin/competitions'}>Cancel</Link>
      </div>
    </form>
  );
}
