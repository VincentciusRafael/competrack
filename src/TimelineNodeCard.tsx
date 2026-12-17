import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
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

/**
 * Long text clamped to a few lines, with the full content in a modal.
 * The modal is portalled to the body so the card's backdrop-filter can't
 * trap the fixed positioning.
 */
interface ExpandableProps {
  text: string;
  /** Small label above the modal heading. */
  kicker: string;
  /** Modal heading. */
  title: string;
  /** Class for the clamped paragraph (controls typography + line clamp). */
  className: string;
}

function ExpandableText({ text, kicker, title, className }: ExpandableProps) {
  const id = useId();
  const ref = useRef<HTMLParagraphElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [overflowing, setOverflowing] = useState(false);
  const [open, setOpen] = useState(false);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const check = () => setOverflowing(el.scrollHeight > el.clientHeight + 1);
    check();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, [text]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
      triggerRef.current?.focus();
    };
  }, [open]);

  if (!text) return null;

  return (
    <>
      <p ref={ref} className={className}>{text}</p>
      {overflowing && (
        <button ref={triggerRef} type="button" className="read-more" onClick={() => setOpen(true)} aria-haspopup="dialog">
          Read more <span aria-hidden="true">→</span>
        </button>
      )}
      {open && createPortal(
        <div className="desc-modal" onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
          <div className="desc-dialog" role="dialog" aria-modal="true" aria-labelledby={id}>
            <div className="desc-head">
              <p className="desc-kicker">{kicker}</p>
              <button ref={closeRef} type="button" className="desc-close" aria-label="Close full text" onClick={() => setOpen(false)}>×</button>
            </div>
            <h3 id={id}>{title}</h3>
            <p className="desc-full">{text}</p>
            <div className="desc-foot">
              <button type="button" className="desc-done" onClick={() => setOpen(false)}>Close</button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}

function Description({ title, text }: { title: string; text: string }) {
  return <ExpandableText text={text} kicker="Competition brief" title={title} className="desc clamped" />;
}

/** Poster = tab. Expands the .drop panel below it. */
export function TimelineNodeCard({ c, pos, open, checks, onToggle, onCheck, onActive }: Props) {
  return (
    <motion.article
      className={`item ${c.status}${pos % 2 ? ' alt' : ''}${open ? ' open' : ''}`} data-t={c.theme} id={`c${pos}`}
      viewport={{ margin: '-50% 0px -50% 0px' }} onViewportEnter={onActive}
    >
      <div className="meta-col">
        <motion.div
          className="yr-head"
          initial={{ opacity: 0, x: -60 }} whileInView={{ opacity: 1, x: 0 }}
          viewport={{ once: false, amount: 0.3 }} transition={{ duration: 0.9, ease }}
        >
          <span className="yr gt">{c.year}</span>
          <span className="yr-rule" aria-hidden="true" />
        </motion.div>
        <div className="meta">
          <div className="meta-top">
            <p className="kv">{c.level && <b>{LEVELS[c.level].label}</b>}{c.category}</p>
            <span className={`out ${c.status}`}>{outcome(c)}</span>
          </div>
          <h2>{c.title}</h2>
          <p className="org">{c.organizer}</p>
          <Description title={c.title} text={c.description} />
          <ol className="st">
            {c.stages.map((s) => (
              <li key={s.id} className={s.state}><b>{s.state === 'completed' ? '✓' : s.state === 'eliminated' ? '✕' : ''}</b><span>{s.name}</span>{s.dates}</li>
            ))}
          </ol>
          {c.status === 'failed' && c.evaluationNote && (
            <div className="note">
              <strong>Post-Mortem / Evaluation Note</strong>
              <ExpandableText text={c.evaluationNote} kicker="Post-mortem" title={c.title} className="note-body clamped" />
            </div>
          )}
          <div className="lk">{c.links.map(([label, url]) => <a key={`${label}${url}`} href={url} target="_blank" rel="noopener noreferrer">{label}</a>)}</div>
        </div>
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
