import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { archiveDaysLeft, archiveExpiryDate, fmtDate } from './lib/format';
import { LEVELS } from './tokens';
import type { ArchiveReason, PublicCompetition } from './types';

const REASON_LABEL: Record<ArchiveReason, string> = {
  timeline_ended: 'Timeline ended',
  eliminated: 'Eliminated',
};

const reasonLabel = (r: ArchiveReason | null) => (r ? REASON_LABEL[r] : 'Archived');
const outcomeLabel = (c: PublicCompetition) =>
  c.status === 'passed' ? (c.placement ? `Winner · ${c.placement}` : 'Passed') : c.status === 'failed' ? 'Not passed' : 'Ongoing';

/** Public archive: competitions that left the timeline, kept for 30 days. */
export function ArchiveSection({ items }: { items: PublicCompetition[] }) {
  const [selected, setSelected] = useState<PublicCompetition | null>(null);
  const returnFocus = useRef<HTMLButtonElement | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();

  useEffect(() => {
    if (!selected) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setSelected(null); };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
      returnFocus.current?.focus();
    };
  }, [selected]);

  return (
    <section className="archive" id="archive" aria-labelledby="archive-title">
      <div className="arc-head">
        <div>
          <p className="arc-kicker">Past competitions</p>
          <h2 id="archive-title" className="gt">Archive</h2>
        </div>
        <span className="arc-count" aria-label={`${items.length} archived competition${items.length === 1 ? '' : 's'}`}>{items.length}</span>
      </div>
      <p className="arc-note">Competitions stay here for 30 days after their timeline ends, then they are removed automatically.</p>

      {items.length === 0 ? (
        <p className="arc-empty">Nothing archived yet.</p>
      ) : (
        <div className="arc-grid">
          {items.map((c) => (
            <article key={c.id} className="arc-card">
              <p className="arc-top"><span className="arc-year">{c.year}</span><span className="arc-reason">{reasonLabel(c.archiveReason)}</span></p>
              <h3>{c.title}</h3>
              {c.organizer && <p className="arc-org">{c.organizer}</p>}
              <p className="arc-meta">{[c.category, c.level ? LEVELS[c.level].label : ''].filter(Boolean).join(' · ') || 'General'}</p>
              <div className="arc-foot">
                <span className="arc-retention">
                  {c.archivedAt ? `Kept ${archiveDaysLeft(c.archivedAt)} more day${archiveDaysLeft(c.archivedAt) === 1 ? '' : 's'}` : 'Retention pending'}
                </span>
                <button type="button" className="arc-open" aria-haspopup="dialog"
                  onClick={(e) => { returnFocus.current = e.currentTarget; setSelected(c); }}>
                  Details <span aria-hidden="true">→</span>
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {selected && createPortal(
        <div className="desc-modal" onClick={(e) => { if (e.target === e.currentTarget) setSelected(null); }}>
          <div className="desc-dialog arc-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId}>
            <div className="desc-head">
              <p className="desc-kicker">Archive · {reasonLabel(selected.archiveReason)}</p>
              <button ref={closeRef} type="button" className="desc-close" aria-label="Close archived competition" onClick={() => setSelected(null)}>×</button>
            </div>
            <h3 id={titleId}>{selected.title}</h3>
            <p className="arc-detail-meta">
              {[selected.organizer, selected.category, selected.level ? LEVELS[selected.level].label : ''].filter(Boolean).join(' · ') || 'General'}
            </p>
            <div className="arc-chips">
              <span className={`out ${selected.status}`}>{outcomeLabel(selected)}</span>
              <span className="arc-chip">{reasonLabel(selected.archiveReason)}</span>
            </div>
            {selected.description && <p className="desc-full">{selected.description}</p>}

            {selected.stages.length > 0 && (
              <ol className="st arc-stages">
                {selected.stages.map((s) => (
                  <li key={s.id} className={s.state}>
                    <b>{s.state === 'completed' ? '✓' : s.state === 'eliminated' ? '✕' : ''}</b>
                    <span>{s.name}</span>{s.dates}
                  </li>
                ))}
              </ol>
            )}

            {selected.evaluationNote && (
              <div className="note">
                <strong>Post-Mortem / Evaluation Note</strong>
                <p className="note-body">{selected.evaluationNote}</p>
              </div>
            )}

            {selected.links.length > 0 && (
              <div className="lk">
                {selected.links.map(([label, url]) => <a key={`${label}${url}`} href={url} target="_blank" rel="noopener noreferrer">{label}</a>)}
              </div>
            )}

            {selected.archivedAt && (
              <p className="arc-detail-retention">
                Archived {fmtDate(selected.archivedAt.slice(0, 10))} · scheduled for deletion {fmtDate(archiveExpiryDate(selected.archivedAt))}
              </p>
            )}

            <div className="desc-foot">
              <button type="button" className="desc-done" onClick={() => setSelected(null)}>Close</button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </section>
  );
}
