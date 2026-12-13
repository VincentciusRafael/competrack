import { useState } from 'react';
import { Link } from 'react-router-dom';
import { listCompetitions, listMembers, listProgress } from '../lib/api';
import { isActive } from '../lib/derive';
import { daysBetween, daysLeftLabel, fmtDate, fmtRange, timeAgo, todayISO } from '../lib/format';
import { Chip, ErrorBox, Loading, SearchInput, norm, useData } from './ui';

export function Dashboard() {
  const { data, error, reload } = useData(async () => {
    const [competitions, members, progress] = await Promise.all([listCompetitions(), listMembers(), listProgress()]);
    return { competitions, members, progress };
  });
  const [q, setQ] = useState('');
  if (error) return <ErrorBox error={error} retry={reload} />;
  if (!data) return <Loading />;
  const { competitions, members, progress } = data;
  const today = todayISO();
  const active = competitions.filter((c) => isActive(c, today));
  const upcoming = competitions.filter((c) => c.registration_deadline >= today).sort((a, b) => a.registration_deadline.localeCompare(b.registration_deadline));
  const noMembers = competitions.filter((c) => c.registrations.length === 0 && isActive(c, today))
    .sort((a, b) => (a.registration_deadline >= today ? 0 : 1) - (b.registration_deadline >= today ? 0 : 1) || a.registration_deadline.localeCompare(b.registration_deadline));
  const participating = new Set(progress.filter((p) => p.status === 'active').map((p) => p.member_id)).size;
  const recent = [...competitions].sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 5);
  const schedule = competitions.flatMap((c) => c.rounds.filter((r) => !r.is_registration && r.start_date && r.start_date >= today).map((r) => ({ c, r })))
    .sort((a, b) => (a.r.start_date as string).localeCompare(b.r.start_date as string)).slice(0, 6);

  const needle = q.toLowerCase().trim();
  const hitC = needle ? competitions.filter((c) => [c.title, c.organizer, c.category, c.description].some((x) => norm(x).includes(needle))).slice(0, 6) : [];
  const hitM = needle ? members.filter((m) => [m.full_name, m.student_id].some((x) => norm(x).includes(needle))).slice(0, 6) : [];

  return (
    <>
      <h1 className="gt">Dashboard</h1>
      <p className="ad-sub">Overview of competitions, members and upcoming deadlines.</p>
      <div className="ad-bar" style={{ position: 'relative' }}>
        <div className="grow" style={{ position: 'relative' }}>
          <SearchInput value={q} onChange={setQ} placeholder="Search competitions and members…" />
          {needle && (
            <div className="ad-results">
              {!hitC.length && !hitM.length && <p className="ad-muted">No matches.</p>}
              {hitC.length > 0 && <ul className="ad-list">{hitC.map((c) => <li key={c.id}><Link to={`/admin/competitions/${c.id}`}>{c.title}</Link><Chip tone="mute">Competition</Chip></li>)}</ul>}
              {hitM.length > 0 && <ul className="ad-list">{hitM.map((m) => <li key={m.id}><Link to={`/admin/members/${m.id}`}>{m.full_name}</Link><Chip tone="mute">Member</Chip></li>)}</ul>}
            </div>
          )}
        </div>
        <Link className="ad-btn pri" to="/admin/competitions/new">+ New competition</Link>
        <Link className="ad-btn" to="/admin/competitions">Manage competitions</Link>
        <Link className="ad-btn" to="/admin/members">Add / manage members</Link>
      </div>

      <div className="ad-stats">
        <Link className="ad-stat" to="/admin/competitions"><b>{competitions.length}</b><span>Total competitions</span></Link>
        <Link className="ad-stat" to="/admin/members"><b>{members.length}</b><span>Total members</span></Link>
        <Link className="ad-stat" to="/admin/competitions"><b>{active.length}</b><span>Active competitions</span></Link>
        <Link className="ad-stat" to="/admin/members"><b>{participating}</b><span>Members currently participating</span></Link>
        <Link className="ad-stat" to="/admin/competitions"><b>{noMembers.length}</b><span>Competitions without members</span></Link>
      </div>

      <div className="ad-grid ad-g2">
        <section className={`ad-card${noMembers.some((c) => c.registration_deadline >= today && daysBetween(today, c.registration_deadline) <= 14) ? ' warn' : ''}`}>
          <h2>Competitions without members</h2>
          {noMembers.length === 0 ? <p className="ad-muted">Every active competition has members assigned.</p> : (
            <ul className="ad-list">{noMembers.map((c) => {
              const d = daysBetween(today, c.registration_deadline);
              return <li key={c.id}><Link to={`/admin/competitions/${c.id}`}>{c.title}</Link><span><Chip tone={d >= 0 && d <= 14 ? 'bad' : 'mute'}>{d >= 0 ? `Deadline ${daysLeftLabel(d)}` : 'Deadline passed'}</Chip> <Link className="ad-btn sm" to={`/admin/competitions/${c.id}/edit`}>Assign</Link></span></li>;
            })}</ul>
          )}
        </section>
        <section className="ad-card">
          <h2>Upcoming registration deadlines</h2>
          {upcoming.length === 0 ? <p className="ad-muted">No upcoming deadlines.</p> : (
            <ul className="ad-list">{upcoming.slice(0, 6).map((c) => {
              const d = daysBetween(today, c.registration_deadline);
              return <li key={c.id}><Link to={`/admin/competitions/${c.id}`}>{c.title}</Link><span>{fmtDate(c.registration_deadline)} <Chip tone={d <= 3 ? 'bad' : d <= 14 ? 'warn' : 'mute'}>{daysLeftLabel(d)}</Chip></span></li>;
            })}</ul>
          )}
        </section>
        <section className="ad-card">
          <h2>Upcoming round schedules</h2>
          {schedule.length === 0 ? <p className="ad-muted">No upcoming rounds are scheduled.</p> : (
            <ul className="ad-list">{schedule.map(({ c, r }) => <li key={r.id}><span><Link to={`/admin/competitions/${c.id}`}>{c.title}</Link><br /><small className="ad-muted">{r.name}</small></span><span>{fmtRange(r.start_date, r.end_date)}</span></li>)}</ul>
          )}
        </section>
        <section className="ad-card">
          <h2>Recent competition updates</h2>
          {recent.length === 0 ? <p className="ad-muted">No competitions yet.</p> : (
            <ul className="ad-list">{recent.map((c) => <li key={c.id}><Link to={`/admin/competitions/${c.id}`}>{c.title}</Link><span className="ad-muted">{timeAgo(c.updated_at)}</span></li>)}</ul>
          )}
        </section>
      </div>
    </>
  );
}
