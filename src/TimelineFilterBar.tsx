import type { CSSProperties } from 'react';
import { motion } from 'framer-motion';
import type { OutcomeStatus } from './types';
import { TIER_COLORS, TIER_LIST } from './tokens';

export type StatusFilter = 'all' | OutcomeStatus;
interface Props {
  status: StatusFilter; tier: number; counts: Record<StatusFilter, number>;
  onStatus(s: StatusFilter): void; onTier(t: number): void;
}
const PILLS: [StatusFilter, string][] = [['all', 'All'], ['ongoing', 'Ongoing'], ['passed', 'Passed'], ['failed', 'Not passed']];

export function TimelineFilterBar(p: Props) {
  return (
    <>
      <div id="pills" role="group" aria-label="Filter by outcome">
        {PILLS.map(([s, label]) => (
          <button key={s} className={p.status === s ? 'on' : ''} onClick={() => p.onStatus(s)}>
            {p.status === s && <motion.span layoutId="pill" className="ind2" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
            <span style={{ position: 'relative' }}>{label}<i>{p.counts[s]}</i></span>
          </button>
        ))}
      </div>
      <div id="tiers" role="group" aria-label="Filter by level">
        {TIER_LIST.map(({ t, label }) => (
          <button key={t} className={p.tier === t ? 'on' : ''} style={{ '--d': TIER_COLORS[t] } as CSSProperties} onClick={() => p.onTier(p.tier === t ? -1 : t)}>{label}</button>
        ))}
      </div>
    </>
  );
}
