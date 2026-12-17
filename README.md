# CompeTrack

Competition timeline site + admin area, backed by **Supabase** (Postgres, Auth, Row Level Security, pg_cron).
Stack: React 18, TypeScript, Vite, React Router (hash routes), Framer Motion, React Three Fiber, supabase-js.

## 1. Set up Supabase (once)
1. Create a Supabase project. (Use the project that has/will have the **v2** schema. The old `competrack` project uses the v1 tables `competition_stages`/`participations` and is not compatible — the app will report PGRST205 errors if pointed at it.)
2. Run the six files in `supabase/migrations/` **in order** (SQL editor, or `supabase db push`):
   - `…_competrack_schema.sql` – tables, RLS, progression engine, reminder engine, daily pg_cron job
   - `…_seed_existing_data.sql` – imports the six original competitions (and "Nia" as a member with the original outcomes). Only runs on an empty database.
   - `…_fix_view_security.sql` – makes the aggregate views readable through the API and grants them to visitors. **Required**: without it the public timeline and admin pages fail with `permission denied`, and live round results fall back to scheduled dates.
   - `…_service_role_grants.sql` – restores the grants the server-side `create-admin` script needs after Supabase's 2026 Data API grants change. Safe to re-run. (It only grants the trusted server-side `service_role`; browser roles are unchanged.)
   - `…_member_two_fields.sql` – documents the two-field member model (name/nickname + NIM) and indexes NIM for lookup. Additive and safe to re-run; legacy member columns and rows are left untouched.
   - `…_competition_archive.sql` – adds `archived_at`/`archive_reason`, archives competitions when their timeline ends or every participant is eliminated, deletes archives after 30 days, and schedules the daily `competrack-archive-maintenance` pg_cron job. Additive and safe to re-run.
3. Dashboard → **Authentication → Providers → Email**: turn **off** "Allow new users to sign up" (the only account is the admin).
4. Dashboard → **Database → Extensions**: make sure **pg_cron** is enabled (the migrations try to enable it and schedule `competrack-deadline-reminders` daily at 00:10 UTC = 07:10 WIB and `competrack-archive-maintenance` daily at 00:20 UTC = 07:20 WIB).
5. Create the admin account (uses the service-role key **on your machine only**; nothing is stored or shipped):
   ```
   SUPABASE_URL=https://<ref>.supabase.co SUPABASE_SERVICE_ROLE_KEY=<service role key> ADMIN_PASSWORD=070503 npm run create-admin
   ```
   Supabase Auth keeps only a bcrypt hash. The login screen asks for the password only; the account email is taken automatically from `VITE_ADMIN_EMAIL` (default `admin@competrack.local`).
   **A 6-digit password is weak** – change it after the first login by re-running the command with a stronger `ADMIN_PASSWORD`.
6. Verify the connection from the app's point of view (read-only, uses the public anon key only), after configuring `.env.local` in section 2:
   ```
   npm run db:check
   ```
   To inspect the views and the live aggregates directly in the SQL editor, run `supabase/verify_live_round_results.sql`.

## 2. Run the website
```
cp .env.example .env.local     # fill in VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (public anon key only)
npm install
npm run dev                    # or: npm run build
```
Public site: `/#/`  ·  Admin: `/#/admin` (login at `/#/admin/login`).

## UI & 3D
- Stack: React 18 + Vite + TypeScript front end, Supabase data/auth layer, Three.js through React Three Fiber.
- Brand assets live in `public/assets/` (`Logo.png`, `1.jpeg` … `12.jpeg`). The navbar logo and the 3D textures are masked in the browser: only the near-black region *connected to the image border* is cleared, so the white die-cut outlines and enclosed artwork survive.
- A single fixed WebGL canvas renders the hero country-network globe, the sticker star field and the scroll-driven timeline sticker carousel (zig-zag, repeating 1-2-3 pattern). It is lazy-loaded, caps DPR, uses smaller textures on mobile, pauses in background tabs and renders statically with `prefers-reduced-motion`.
- The globe is a dotted wireframe sphere with glowing orbital rings. Country pins come from the timeline data, flight-path arcs follow the countries in chronological order, hovering magnifies a node with a subtle camera zoom, and clicking opens a Y2K details panel. The database has no host-country column, so `src/lib/globeData.ts` reads an optional `host_country` when present and otherwise resolves the country from documented organizer/city/currency hints (falling back to a neutral Global/Online hub). Nothing is written back to Supabase.
- The public timeline is sorted newest first by competition date.

## How it works
- **One admin role.** `public.admin_users` holds at most one row; RLS everywhere checks `is_admin()`. Visitors can only read competitions, rounds, checklists, links and two aggregate views (no member data).
- **Rounds & progression.** Each competition has ordered rounds (Registration, Preliminary, Quarterfinal, Semifinal, Final, custom). A member gets a result row only for rounds they have *reached*: Qualified → next round unlocks (Pending); Not qualified → progression stops and later rounds never exist for that member (an evaluation note is required). Changing an earlier decision recalculates everything after it. Every change is kept in `qualification_history`.
- **Registration deadline** is the single source of truth; the Registration round's end date always follows it.
- **Reminders.** `generate_deadline_notifications()` runs daily via pg_cron (no login needed) and also right after a competition/deadline/membership change. It creates H-14/H-7/H-3/H-1 reminders and a higher-priority "no members assigned" alert; a unique constraint prevents duplicates. If a run is missed, the current milestone is caught up. The admin dashboard also triggers an idempotent catch-up at login.
- **Members** have only two app-managed fields: **full name / nickname** and **NIM**. The picker, list, detail page, and dashboard search all use those fields. Legacy v1 columns (`email`, `phone`, `institution`, `notes`) stay in the table only to preserve old records; the v2 app never reads or writes them.
- **Search** on Dashboard, Competitions and Members filters live Supabase data (names, organizer, category, NIM …).

## Notes on the migration from the old version
- Removed: "A: Drop-down / B: Flip" switch (the drop-down panel behaviour is kept), Local/Campus level, "Nia's …" texts, `mockCompetitions.ts` and the mock-data `standalone/index.html` prototype.
- The former Local/Campus competition ("Campus Smart-City DevFest") is imported **without a level**; its name is unchanged because it is the competition's real title.
