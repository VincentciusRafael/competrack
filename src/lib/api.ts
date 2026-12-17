import { supabase, SUPABASE_HOST } from './supabase';
import type {
  AppNotification, CompetitionFull, HistoryRow, Member, Progress, QualStatus, Registration, Round, RoundResult,
} from '../types';

/** Turns a Supabase/PostgREST/network error into a message an admin can act on. */

export function errMsg(e: unknown): string {
  if (!e) return 'Something went wrong.';

  const x = e as {
    message?: string;
    code?: string;
    details?: string;
    hint?: string;
  } | null;

  console.error('Supabase error details:', x);

  if (e instanceof TypeError || /failed to fetch|networkerror|load failed|fetch failed/i.test(x?.message ?? '')) {
    return `Cannot reach Supabase at ${SUPABASE_HOST}. Check your internet connection and VITE_SUPABASE_URL in .env.local.`;
  }

  if (!x) return 'Something went wrong.';
  const text = `${x.code ?? ''} ${x.message ?? ''} ${x.details ?? ''}`;

  if (/invalid api key|invalid jwt|jwt expired|no api key/i.test(text)) {
    return `Supabase rejected the API key for ${SUPABASE_HOST}. Check VITE_SUPABASE_ANON_KEY in .env.local (use the public publishable/anon key, never a secret/service-role key).`;
  }

  if (x.code === 'PGRST205' || x.code === '42P01') {
    return `The database at ${SUPABASE_HOST} is missing part of the CompeTrack schema. Run the SQL files in supabase/migrations/ in order, then reload. Details: ${x.message ?? '-'}`;
  }

  if (x.code === 'PGRST202') {
    return `The database at ${SUPABASE_HOST} is missing a CompeTrack function. Run the SQL files in supabase/migrations/ in order, then reload. Details: ${x.message ?? '-'}`;
  }

  if (x.code === '23505') {
    if (/registrations_unique_member/.test(`${x.message} ${x.details}`))
      return 'This member is already registered in the competition.';
    return 'That record already exists.';
  }

  if (x.code === '42501' || /row-level security|permission denied/i.test(x.message || '')) {
    return `Permission denied by the database (${SUPABASE_HOST}). If you are the admin, run the latest migration in supabase/migrations/ so the views and grants are up to date. Details: ${x.message || 'not authorized'}`;
  }

  if (x.code === '23503')
    return 'This record is still referenced by other data.';

  return x.message || 'Something went wrong.';
}

const ok = <T,>(r: { data: T | null; error: unknown }): T => { if (r.error) throw r.error; return r.data as T; };
const sortRounds = (rs: Round[]) => [...rs].sort((a, b) => a.round_order - b.round_order).map((r) => ({ ...r, round_tasks: [...(r.round_tasks ?? [])].sort((a, b) => a.sort_order - b.sort_order) }));

/* ---------- competitions (public readable; writes are admin-only via RLS) ---------- */
const PUBLIC_SELECT = '*, competition_rounds(*, round_tasks(*)), competition_links(*)';   // safe for anonymous visitors
const COMP_SELECT = PUBLIC_SELECT + ', registrations(id, member_id)';                      // admin only (registrations are private)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const shape = (c: any): CompetitionFull => {
  const { competition_rounds, competition_links, registrations, ...rest } = c;
  return {
    ...rest, rounds: sortRounds(competition_rounds ?? []),
    links: [...(competition_links ?? [])].sort((a: { sort_order: number }, b: { sort_order: number }) => a.sort_order - b.sort_order),
    registrations: registrations ?? [],
  };
};
export const listCompetitions = async (): Promise<CompetitionFull[]> => ok(await supabase.from('competitions').select(COMP_SELECT)).map(shape);
const listPublicCompetitions = async (): Promise<CompetitionFull[]> => ok(await supabase.from('competitions').select(PUBLIC_SELECT)).map(shape);
export const getCompetition = async (id: string): Promise<CompetitionFull | null> => {
  const d = ok(await supabase.from('competitions').select(COMP_SELECT).eq('id', id).maybeSingle());
  return d ? shape(d) : null;
};

export interface RoundStat { round_id: string; competition_id: string; reached: number; qualified: number; pending: number; not_qualified: number }
export interface CompStat { competition_id: string; participants: number; active_count: number; completed_count: number; eliminated_count: number; results: string[]; notes: string[] }

/**
 * Public page data. Competitions are essential; the aggregate views are used for
 * live round outcomes. If those views are temporarily unreadable (missing grants
 * or an unapplied migration), we still render the competitions from their dates
 * and return a warning instead of failing the whole page.
 */
export const fetchPublicData = async () => {
  const [compRes, roundRes, statRes] = await Promise.allSettled([
    listPublicCompetitions(),
    supabase.from('public_round_stats').select('*').then((r) => ok(r) as RoundStat[]),
    supabase.from('public_competition_stats').select('*').then((r) => ok(r) as CompStat[]),
  ]);

  if (compRes.status === 'rejected') throw compRes.reason;

  // Archived competitions leave the active timeline but stay readable in the archive section.
  const split = (list: CompetitionFull[]) => ({
    competitions: list.filter((c) => !c.archived_at),
    archived: list.filter((c) => !!c.archived_at),
  });

  // Keep whichever aggregate view succeeded. A single broken view must not
  // throw away the live data the other one still provides.
  const roundStats: RoundStat[] = roundRes.status === 'fulfilled' ? roundRes.value : [];
  const compStats: CompStat[] = statRes.status === 'fulfilled' ? statRes.value : [];
  const failedViews = [
    roundRes.status === 'rejected' ? 'public_round_stats' : '',
    statRes.status === 'rejected' ? 'public_competition_stats' : '',
  ].filter(Boolean);

  if (failedViews.length) {
    const reasons = [roundRes, statRes]
      .filter((r): r is PromiseRejectedResult => r.status === 'rejected')
      .map((r) => r.reason);
    console.warn(`Public aggregate view(s) unavailable: ${failedViews.join(', ')}`, ...reasons);
    const partial = roundStats.length > 0 || compStats.length > 0;
    return {
      ...split(compRes.value),
      roundStats,
      compStats,
      warning: partial
        ? `Some live round data is temporarily unavailable (${failedViews.join(', ')}). Apply supabase/migrations/20261213000000_fix_view_security.sql in Supabase, then reload this page.`
        : 'Live round results are temporarily unavailable, so this page is showing the scheduled dates. The database migration 20261213000000_fix_view_security.sql has not been applied yet. Admins can run "npm run db:check" for details.',
    };
  }

  return {
    ...split(compRes.value),
    roundStats,
    compStats,
    warning: '',
  };
};

export interface SavePayload {
  id?: string | null;
  competition: Record<string, unknown>;
  links: { label: string; url: string }[];
  rounds: { id?: string | null; name: string; is_registration: boolean; start_date: string | null; end_date: string | null; description: string; tasks: { label: string; done: boolean }[] }[];
  member_ids?: string[];
}
export const saveCompetition = async (p: SavePayload): Promise<string> => ok(await supabase.rpc('save_competition', { p }));
export const deleteCompetition = async (id: string) => { ok(await supabase.from('competitions').delete().eq('id', id)); };
/** Returns an archived competition to the active timeline and restarts nothing (archived_at is cleared). */
export const restoreCompetition = async (id: string) => { ok(await supabase.from('competitions').update({ archived_at: null, archive_reason: null }).eq('id', id)); };

/* ---------- members ---------- */
/** Only the two member identity fields are read/written by the app. Legacy v1 columns stay in the table for data preservation. */
export type MemberInput = Pick<Member, 'full_name' | 'student_id'>;
const MEMBER_SELECT = 'id, full_name, student_id';
const memberPayload = (m: MemberInput): MemberInput => ({
  full_name: m.full_name.trim(),
  student_id: m.student_id?.trim() || null,
});
export const listMembers = async (): Promise<Member[]> => ok(await supabase.from('members').select(MEMBER_SELECT).order('full_name'));
export const getMember = async (id: string): Promise<Member | null> => ok(await supabase.from('members').select(MEMBER_SELECT).eq('id', id).maybeSingle());
export const createMember = async (m: MemberInput): Promise<Member> => ok(await supabase.from('members').insert(memberPayload(m)).select(MEMBER_SELECT).single());
export const updateMember = async (id: string, m: MemberInput) => { ok(await supabase.from('members').update(memberPayload(m)).eq('id', id)); };
export const deleteMember = async (id: string) => { ok(await supabase.from('members').delete().eq('id', id)); };

/* ---------- registrations & progression (admin only) ---------- */
export const listProgress = async (competitionId?: string): Promise<Progress[]> => { const q = supabase.from('registration_progress').select('*'); return ok(await (competitionId ? q.eq('competition_id', competitionId) : q)); };
export const listRegistrations = async (): Promise<Registration[]> => ok(await supabase.from('registrations').select('*'));
export const listResults = async (competitionId?: string): Promise<RoundResult[]> => { const q = supabase.from('round_results').select('*'); return ok(await (competitionId ? q.eq('competition_id', competitionId) : q)); };
export const listHistory = async (): Promise<HistoryRow[]> => ok(await supabase.from('qualification_history').select('*').order('changed_at', { ascending: false }));
export const addRegistrations = async (competition_id: string, memberIds: string[]) => {
  if (!memberIds.length) return;
  ok(await supabase.from('registrations').insert(memberIds.map((member_id) => ({ competition_id, member_id }))));
};
export const removeRegistration = async (id: string) => { ok(await supabase.from('registrations').delete().eq('id', id)); };
export const setQualification = async (registration_id: string, round_id: string, status: QualStatus, note: string | null) => {
  ok(await supabase.rpc('set_qualification', { p_registration_id: registration_id, p_round_id: round_id, p_status: status, p_note: note }));
};
export const setFinalResult = async (registration_id: string, final_result: string) => {
  ok(await supabase.from('registrations').update({ final_result: final_result.trim() || null }).eq('id', registration_id));
};

/* ---------- notifications ---------- */
export const listNotifications = async (): Promise<AppNotification[]> =>
  ok(await supabase.from('notifications').select('*, competitions(title, registration_deadline, registrations(count))').order('created_at', { ascending: false }).limit(100));
export const markNotification = async (id: string, is_read: boolean) => { ok(await supabase.from('notifications').update({ is_read }).eq('id', id)); };
export const markAllNotificationsRead = async () => { ok(await supabase.from('notifications').update({ is_read: true }).eq('is_read', false)); };
export const runDeadlineCheck = async (): Promise<number> => ok(await supabase.rpc('run_deadline_check'));
