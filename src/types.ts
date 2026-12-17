export type AspectRatioType = '1:1' | '3:4' | '4:3';
export type OutcomeStatus = 'ongoing' | 'passed' | 'failed';
export type StageState = 'completed' | 'current' | 'upcoming' | 'eliminated';
export type Level = 'regional' | 'national' | 'international';
/** Colour theme index (CSS [data-t="1..3"]): 1 Regional, 2 National, 3 International */
export type TierIndex = 1 | 2 | 3;
export type QualStatus = 'pending' | 'qualified' | 'not_qualified';
export type RegStatus = 'active' | 'eliminated' | 'completed';
/** Why a competition left the active timeline. */
export type ArchiveReason = 'timeline_ended' | 'eliminated';

/* ---------- database rows ---------- */
export interface Competition {
  id: string; title: string; organizer: string; category: string; level: Level | null; description: string;
  ratio: AspectRatioType; registration_deadline: string; poster_url: string | null; poster_lines: string[];
  poster_color_a: string; poster_color_b: string; poster_tag: string; created_at: string; updated_at: string;
  /** Set by the database archive job; the row is deleted 30 days later. */
  archived_at?: string | null;
  archive_reason?: ArchiveReason | null;
  /** Optional host country (ISO code or name). Read when present; never required. */
  host_country?: string | null;
}
export interface RoundTask { id: string; round_id: string; label: string; done: boolean; sort_order: number }
export interface Round {
  id: string; competition_id: string; name: string; round_order: number; is_registration: boolean;
  start_date: string | null; end_date: string | null; date_label: string | null; description: string;
  round_tasks?: RoundTask[];
}
export interface CompLink { id: string; competition_id: string; label: string; url: string; sort_order: number }
export interface Member {
  id: string; full_name: string; student_id: string | null;
}
export interface Registration { id: string; competition_id: string; member_id: string; final_result: string | null; created_at: string }
export interface RoundResult {
  id: string; registration_id: string; round_id: string; competition_id: string; status: QualStatus;
  note: string | null; decided_at: string | null; created_at: string;
}
export interface HistoryRow {
  id: string; registration_id: string; round_id: string | null; round_name: string; old_status: QualStatus | null;
  new_status: QualStatus | null; note: string | null; changed_at: string;
}
export interface Progress {
  registration_id: string; competition_id: string; member_id: string; final_result: string | null; registered_at: string;
  current_round_id: string | null; current_round_name: string | null; current_round_order: number | null;
  current_round_status: QualStatus | null; status: RegStatus;
}
export interface AppNotification {
  id: string; competition_id: string; kind: 'deadline_reminder' | 'no_members'; milestone: 14 | 7 | 3 | 1;
  deadline_date: string; severity: 'info' | 'warning' | 'urgent' | 'critical'; title: string; message: string;
  is_read: boolean; read_at: string | null; created_at: string;
  competitions?: { title: string; registration_deadline: string; registrations: { count: number }[] } | null;
}

/** Competition with its rounds (ordered), checklist items and links. */
export interface CompetitionFull extends Competition {
  rounds: Round[]; links: CompLink[]; registrations: { id: string; member_id: string }[];
}

/* ---------- public timeline view model ---------- */
export interface PublicStage { id: string; name: string; dates: string; state: StageState; log: string; tasks: { id: string; label: string; done: boolean }[] }
export interface PublicCompetition {
  id: string; year: string; level: Level | null; filterTier: TierIndex | null; theme: TierIndex;
  title: string; organizer: string; category: string; ratio: AspectRatioType; description: string;
  status: OutcomeStatus; placement?: string; evaluationNote?: string;
  stages: PublicStage[]; links: [label: string, url: string][]; img: string;
  /** Earliest competition date (YYYY-MM-DD) used for sorting and the globe route. */
  date: string;
  /** Resolved host country code (ISO alpha-2 or GLOBAL) for the hero globe. */
  country: string;
  /** Non-null when the competition has left the active timeline. */
  archivedAt: string | null;
  archiveReason: ArchiveReason | null;
}
