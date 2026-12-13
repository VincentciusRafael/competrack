-- CompeTrack v2 member model: full name / nickname + NIM.
--
-- The v2 app now reads and writes only:
--   * full_name  – full name or nickname (already required and non-blank)
--   * student_id – NIM / student identification number
--
-- The old v1 columns (email, phone, institution, notes) are intentionally kept.
-- They are no longer read or written by the app, but keeping them preserves any
-- data already stored in older deployments. No member rows are deleted here.
--
-- NIM is not made unique: legacy rows may contain duplicate or blank NIMs, and
-- a unique constraint would make this migration fail instead of preserving them.
-- This partial index only speeds up name/NIM lookups and is safe to re-run.

create index if not exists members_student_id_idx
  on public.members (lower(btrim(student_id)))
  where student_id is not null and btrim(student_id) <> '';

comment on table public.members is
  'CompeTrack members. v2 uses full_name (name/nickname) and student_id (NIM); legacy contact columns are kept for data preservation.';
comment on column public.members.full_name is
  'Member full name or nickname. Required and non-blank.';
comment on column public.members.student_id is
  'NIM (student identification number). Optional for legacy rows; not unique because old data may contain duplicates.';
comment on column public.members.email is
  'Legacy v1 field kept for existing data. Not read or written by the v2 app.';
comment on column public.members.phone is
  'Legacy v1 field kept for existing data. Not read or written by the v2 app.';
comment on column public.members.institution is
  'Legacy v1 field kept for existing data. Not read or written by the v2 app.';
comment on column public.members.notes is
  'Legacy v1 field kept for existing data. Not read or written by the v2 app.';
