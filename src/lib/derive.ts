import { P } from '../poster';
import { resolveCompetitionCountry } from './globeData';
import { DEFAULT_THEME, LEVELS } from '../tokens';
import type { CompetitionFull, PublicCompetition, PublicStage, Round, StageState } from '../types';
import type { CompStat, RoundStat } from './api';
import { fmtRange, todayISO } from './format';

export const roundDates = (r: Round): string => r.date_label || fmtRange(r.start_date, r.end_date);

/** Calendar-based state, used while a competition has no participants yet. */
const dateState = (r: Round, today: string): StageState => {
  if (r.end_date && r.end_date < today) return 'completed';
  if (r.start_date && r.start_date <= today && (!r.end_date || r.end_date >= today)) return 'current';
  return 'upcoming';
};

export const posterFor = (c: CompetitionFull): string => {
  if (c.poster_url) return c.poster_url;
  const lines = c.poster_lines.length ? c.poster_lines : autoLines(c.title);
  return P(c.ratio, lines, c.poster_color_a, c.poster_color_b, c.poster_tag);
};
export const autoLines = (title: string): string[] => {
  const words = title.toUpperCase().split(/\s+/).filter(Boolean);
  const out: string[] = []; let cur = '';
  for (const w of words) { if (cur && (cur + ' ' + w).length > 12) { out.push(cur); cur = w; } else cur = cur ? `${cur} ${w}` : w; }
  if (cur) out.push(cur);
  return out.slice(0, 4);
};

export const competitionYear = (c: CompetitionFull): string => {
  const first = c.rounds.find((r) => r.start_date)?.start_date ?? c.registration_deadline;
  return first.slice(0, 4);
};
const sortKey = (c: CompetitionFull) => c.rounds.map((r) => r.start_date).filter(Boolean).sort()[0] ?? c.registration_deadline;

/**
 * Builds the public card model. Round states come from real progression data when the
 * competition has participants (nobody is named), and from the calendar otherwise.
 */
export function toPublic(c: CompetitionFull, rs: Map<string, RoundStat>, cs: CompStat | undefined, today = todayISO()): PublicCompetition {
  // public_competition_stats may be unavailable while public_round_stats still works.
  // In that case derive the participant count from the rounds that were reached.
  const reached = c.rounds.map((r) => rs.get(r.id)?.reached ?? 0);
  const participants = cs?.participants ?? (reached.length ? Math.max(...reached) : 0);
  const stages: PublicStage[] = c.rounds.map((r) => {
    const s = rs.get(r.id);
    let state: StageState;
    if (participants > 0 && s) state = s.reached === 0 ? 'upcoming' : s.pending > 0 ? 'current' : s.qualified > 0 ? 'completed' : 'eliminated';
    else state = dateState(r, today);
    return { id: r.id, name: r.name, dates: roundDates(r), state, log: r.description, tasks: (r.round_tasks ?? []).map((t) => ({ id: t.id, label: t.label, done: t.done })) };
  });
  const results = cs?.results ?? [];
  const passed = results.length > 0 || (cs?.completed_count ?? 0) > 0;
  // Only declare "failed" when the competition-level aggregate is available;
  // otherwise a partial load would wrongly label an ongoing competition as failed.
  const failed = !!cs && !passed && participants > 0 && cs.active_count === 0;
  const lvl = c.level;
  return {
    id: c.id, year: competitionYear(c), level: lvl, filterTier: lvl ? LEVELS[lvl].t : null, theme: lvl ? LEVELS[lvl].t : DEFAULT_THEME,
    title: c.title, organizer: c.organizer, category: c.category, ratio: c.ratio, description: c.description,
    status: passed ? 'passed' : failed ? 'failed' : 'ongoing',
    placement: passed ? (results.length ? results[0] + (results.length > 1 ? ` +${results.length - 1}` : '') : undefined) : undefined,
    evaluationNote: failed ? (cs?.notes ?? []).join('\n\n') : undefined,
    stages, links: c.links.map((l) => [l.label, l.url] as [string, string]), img: posterFor(c),
    date: sortKey(c), country: resolveCompetitionCountry(c),
    archivedAt: c.archived_at ?? null, archiveReason: c.archive_reason ?? null,
  };
}

export const buildPublicList = (cs: CompetitionFull[], roundStats: RoundStat[], compStats: CompStat[]): PublicCompetition[] => {
  const rs = new Map(roundStats.map((r) => [r.round_id, r]));
  const st = new Map(compStats.map((s) => [s.competition_id, s]));
  const today = todayISO();
  // Newest competition first; created_at breaks ties so the order is stable.
  return [...cs].sort((a, b) => sortKey(b).localeCompare(sortKey(a)) || b.created_at.localeCompare(a.created_at)).map((c) => toPublic(c, rs, st.get(c.id), today));
};

/* ---------- admin helpers ---------- */
/** A competition is active until its last date (deadline or any round) has passed. */
export const lastDate = (c: CompetitionFull): string => [c.registration_deadline, ...c.rounds.flatMap((r) => [r.start_date, r.end_date])].filter(Boolean).sort().slice(-1)[0] as string;
export const isActive = (c: CompetitionFull, today = todayISO()): boolean => lastDate(c) >= today;
export const levelLabel = (c: { level: keyof typeof LEVELS | null }): string => (c.level ? LEVELS[c.level].label : '—');
