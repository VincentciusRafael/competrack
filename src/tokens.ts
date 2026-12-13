import type { Level, TierIndex } from './types';
/** Accent per level; the page palette itself lives in index.css as [data-t="1..3"] */
export const TIER_COLORS: Record<number, string> = { 1: '#fdba74', 2: '#e9c46a', 3: '#7dd3fc' };
export const LEVELS: Record<Level, { label: string; t: TierIndex }> = {
  regional: { label: 'Regional', t: 1 },
  national: { label: 'National', t: 2 },
  international: { label: 'International', t: 3 },
};
export const LEVEL_KEYS = Object.keys(LEVELS) as Level[];
export const TIER_LIST: { t: TierIndex; label: string }[] = LEVEL_KEYS.map((k) => ({ t: LEVELS[k].t, label: LEVELS[k].label }));
export const DEFAULT_THEME: TierIndex = 2;
export const STATE_ICON = { completed: '✓', eliminated: '✕', current: '●', upcoming: '○' } as const;
export const ROUND_PRESETS = ['Preliminary Round', 'Quarterfinal', 'Semifinal', 'Final'] as const;
