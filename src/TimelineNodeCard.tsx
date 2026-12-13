import { motion } from 'framer-motion';
import type { PublicCompetition } from './types';
import { LEVELS, STATE_ICON } from './tokens';

type Checks = Record<string, number>;
interface Props {
  c: PublicCompetition; pos: number; open: boolean; checks: Checks;
  onToggle(): void; onCheck(key: string, v: number): void; onActive(): void;
}
const outcome = (c: PublicCompetition) => (c.status === 'passed' ? (c.placement ? `Winner · ${c.placement}` : 'Passed') : c.status === 'failed' ? 'Not passed' : 'Ongoing');
const ease = [0.2, 0.7, 0.2, 1] as const;

function Panel({ c, checks, onCheck }: { c: PublicCompetition; checks: Checks; onCheck(k: string, v: number): void }) {
  return (
    <>
      {c.stages.map((s) => (
        <div key={s.id} className={`sg ${s.state}`}>
          <h4><b>{STATE_ICON[s.state]}</b>{s.name}<small>{s.dates}</small></h4>
          {s.log && <p>{s.log}</p>}
          <ul>
            {s.tasks.map((q) => (
              <li key={q.id}><label><input type="checkbox" checked={!!checks[q.id]} onChange={(e) => onCheck(q.id, e.target.checked ? 1 : 0)} />{q.label}</label></li>
            ))}
          </ul>
        </div>
      ))}
    </>
  );
}

/** Poster = tab. Expands the .drop panel below it. */
export function TimelineNodeCard({ c, pos, open, checks, onToggle, onCheck, onActive }: Props) {
  return (
    <motion.article
      className={`item ${c.status}${pos % 2 ? ' alt' : ''}${open ? ' open' : ''}`} data-t={c.theme} id={`c${pos}`}
      viewport={{ margin: '-50% 0px -50% 0px' }} onViewportEnter={onActive}
    >
      <div className="meta">
        <motion.div className="yr gt" initial={{ opacity: 0, x: -60 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: false, amount: 0.3 }} transition={{ duration: 0.9, ease }}>{c.year}</motion.div>
        <p className="kv">{c.level && <b>{LEVELS[c.level].label}</b>}{c.category}</p>
        <h2>{c.title}</h2>
        <p className="org">{c.organizer}</p>
        <span className={`out ${c.status}`}>{outcome(c)}</span>
        <p className="desc">{c.description}</p>
        <ol className="st">
          {c.stages.map((s) => (
            <li key={s.id} className={s.state}><b>{s.state === 'completed' ? '✓' : s.state === 'eliminated' ? '✕' : ''}</b><span>{s.name}</span>{s.dates}</li>
          ))}
        </ol>
        {c.status === 'failed' && c.evaluationNote && <div className="note" style={{ whiteSpace: 'pre-line' }}><strong>Post-Mortem / Evaluation Note</strong>{c.evaluationNote}</div>}
        <div className="lk">{c.links.map(([label, url]) => <a key={`${label}${url}`} href={url} target="_blank" rel="noopener noreferrer">{label}</a>)}</div>
      </div>
      <motion.div className="pos" initial={{ opacity: 0, y: 50, scale: 0.94 }} whileInView={{ opacity: 1, y: 0, scale: 1 }} viewport={{ once: false, amount: 0.2 }} transition={{ duration: 0.9, delay: 0.1, ease }}>
        <div className={`flip r${c.ratio.replace(':', '')}`}>
          <button className="face front" aria-expanded={open} aria-label={`Open log and checklist for ${c.title}`} onClick={onToggle}>
            <img src={c.img} alt={`Poster artwork for ${c.title}`} loading="lazy" />
            <span className="ar">{c.ratio}</span><span className="hint">Open log and checklist</span>
          </button>
        </div>
      </motion.div>
      <div className="drop"><div><div className="g4"><Panel c={c} checks={checks} onCheck={onCheck} /></div></div></div>
    </motion.article>
  );
}
