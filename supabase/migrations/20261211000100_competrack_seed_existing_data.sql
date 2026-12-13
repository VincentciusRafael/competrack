-- =====================================================================
-- CompeTrack · one-time import of the data that used to live in src/mockCompetitions.ts
--   * the six competitions, their four stages (now rounds), checklists and links
--   * one member, "Nia", registered in all six with the same outcomes as before
-- Runs only on an empty database, so re-running the migration never duplicates data.
-- Progression is replayed through the same engine the app uses (public._apply_decision).
-- The Local / Campus level no longer exists: that competition is imported without a level.
-- =====================================================================
do $seed$
declare
  data jsonb := $json$[
  {"title":"East Java Youth Innovation Paper","organizer":"Dewan Riset Daerah Jawa Timur","category":"Scientific Paper / Essay","level":"regional","ratio":"3:4",
   "description":"A paper on AI-assisted waste sorting for Surabaya’s urban kampung, modelling sorting accuracy and household adoption across three pilot neighborhoods.",
   "poster":{"lines":["EAST JAVA","YOUTH","INNOVATION","PAPER"],"a":"#b45309","b":"#7c2d12","tag":"REGIONAL 2025"},
   "links":[["Guidebook","https://example.com/ejyip/guidebook"],["Official Portal","https://example.com/ejyip"]],
   "rounds":[
    {"name":"Registration","start":"2025-08-01","end":"2025-08-15","label":"1–15 Aug 2025","desc":"Registered as a solo author and joined the briefing webinar.","tasks":[["Submit registration form",1],["Upload student ID",1]]},
    {"name":"Round 1 · Preliminary","start":"2025-08-16","end":"2025-09-05","label":"16 Aug – 5 Sep 2025","desc":"Sent a 6-page proposal on AI waste sorting. Not selected for Round 2.","tasks":[["Draft abstract and literature review",1],["Run a primary field survey",0]],
     "result":"not_qualified","note":"Did not advance past Round 1: Literature review required stronger empirical primary survey data rather than secondary citations. Lesson: run a 50-respondent field survey before drafting."},
    {"name":"Round 2 · Semifinal","start":"2025-10-01","end":"2025-10-31","label":"Oct 2025","desc":"Locked: only advancing authors reach this stage.","tasks":[["Full paper revision",0]]},
    {"name":"Round 3 · Grand Final","start":"2025-11-01","end":"2025-11-30","label":"Nov 2025","desc":"Locked: the final ran without this entry.","tasks":[["Final presentation",0]]}]},
  {"title":"Campus Smart-City DevFest","organizer":"Faculty of Information Systems Student Board","category":"Web Development","level":null,"ratio":"4:3",
   "description":"CityPulse, a dashboard that merges traffic, air-quality and shuttle feeds on Next.js and PostGIS. The jury praised its service boundaries and caching strategy.",
   "poster":{"lines":["CAMPUS","SMART-CITY","DEVFEST"],"a":"#0f766e","b":"#064e3b","tag":"2025"},
   "final_result":"Best Technical Architecture",
   "links":[["GitHub Repo","https://example.com/citypulse/repo"],["Live Demo","https://example.com/citypulse"],["Guidebook","https://example.com/devfest/guidebook"]],
   "rounds":[
    {"name":"Registration","start":"2025-09-01","end":"2025-09-10","label":"1–10 Sep 2025","desc":"Formed a team of three and registered.","tasks":[["Register team",1],["Pick the city-data topic",1]]},
    {"name":"Round 1 · Preliminary","start":"2025-09-11","end":"2025-09-20","label":"11–20 Sep 2025","desc":"Proposal accepted with a service-boundary diagram.","tasks":[["Write 2-page proposal",1],["Draw architecture diagram",1]],"result":"qualified"},
    {"name":"Round 2 · Semifinal","start":"2025-10-04","end":"2025-10-05","label":"4–5 Oct 2025","desc":"Prototype demoed to the jury with live traffic feeds.","tasks":[["Ship ingestion pipeline",1],["Record fallback demo video",1]],"result":"qualified"},
    {"name":"Round 3 · Grand Final","start":"2025-10-18","end":"2025-10-18","label":"18 Oct 2025","desc":"Presented CityPulse and won Best Technical Architecture.","tasks":[["Rehearse 7-minute pitch",1],["Publish repo and live demo",1]],"result":"qualified"}]},
  {"title":"Global AI Builder Hack","organizer":"BuildAI Foundation","category":"Hackathon","level":"international","ratio":"1:1",
   "description":"LegalLens, a multilingual assistant that explains contracts in plain Bahasa and English with clause-level risk flags and a citation view.",
   "poster":{"lines":["GLOBAL","AI BUILDER","HACK"],"a":"#1d4ed8","b":"#1e1b4b","tag":"INTERNATIONAL 2026"},
   "links":[["Project Submission","https://example.com/legallens/submission"],["Official Portal","https://example.com/globalaihack"]],
   "rounds":[
    {"name":"Registration","start":"2026-02-01","end":"2026-02-20","label":"1–20 Feb 2026","desc":"Team of three registered with the LegalLens idea.","tasks":[["Register team",1],["Submit idea abstract",1]]},
    {"name":"Round 1 · Preliminary","start":"2026-02-21","end":"2026-03-10","label":"21 Feb – 10 Mar 2026","desc":"Proposal and working demo passed preliminary review.","tasks":[["Build retrieval pipeline",1],["Record 2-minute demo",1]],"result":"qualified"},
    {"name":"Round 2 · Semifinal","start":"2026-03-28","end":"2026-03-29","label":"28–29 Mar 2026","desc":"Live judging: demo latency passed 3 seconds. Eliminated.","tasks":[["Prepare live demo",1],["Add offline fallback",0]],
     "result":"not_qualified","note":"Eliminated in Round 2: Demo latency exceeded the 3-second benchmark during live judging and lacked offline fallback handling. Lesson: cache likely queries and rehearse on a throttled connection."},
    {"name":"Round 3 · Grand Final","start":"2026-04-18","end":"2026-04-18","label":"18 Apr 2026","desc":"Locked: the final ran without this entry.","tasks":[["Grand final pitch",0]]}]},
  {"title":"Find IT! UI/UX Design Challenge","organizer":"Find IT! National Committee","category":"UI/UX Design","level":"national","ratio":"3:4",
   "description":"SahabatTani, a mobile-first app for smallholder farmers with voice-guided flows and offline crop logs. 24 screens, tested with 12 farmers at 92% task completion.",
   "poster":{"lines":["FIND IT!","UI/UX","DESIGN","CHALLENGE"],"a":"#7c3aed","b":"#be185d","tag":"NATIONAL 2026"},
   "final_result":"1st Runner-Up",
   "links":[["Figma Prototype","https://example.com/sahabattani/figma"],["Guidebook","https://example.com/findit/guidebook"],["Official Portal","https://example.com/findit"]],
   "rounds":[
    {"name":"Registration","start":"2026-06-01","end":"2026-06-20","label":"1–20 Jun 2026","desc":"Registered and picked the smallholder-farmer problem.","tasks":[["Register team",1],["Interview 5 farmers",1]]},
    {"name":"Round 1 · Preliminary","start":"2026-06-21","end":"2026-07-12","label":"21 Jun – 12 Jul 2026","desc":"Submitted the research brief and a 12-screen concept.","tasks":[["Write research brief",1],["Draw wireframes",1]],"result":"qualified"},
    {"name":"Round 2 · Semifinal","start":"2026-08-09","end":"2026-08-10","label":"9–10 Aug 2026","desc":"Presented a clickable prototype; 12 farmers tested it.","tasks":[["Build Figma prototype",1],["Moderated usability tests",1]],"result":"qualified"},
    {"name":"Round 3 · Grand Final","start":"2026-10-10","end":"2026-10-10","label":"10 Oct 2026","desc":"Final pitch delivered; placed 1st Runner-Up.","tasks":[["Polish 24 screens",1],["Rehearse live pitch",1]],"result":"qualified"}]},
  {"title":"IDEAS National BPC","organizer":"IDEAS Business Community","category":"Business Plan (BPC)","level":"national","ratio":"4:3",
   "description":"EduLoop, a micro-credential marketplace linking vocational students with local small businesses. Round 2 needs a financial model, a go-to-market plan and two partner letters.",
   "poster":{"lines":["IDEAS","NATIONAL","BUSINESS PLAN","COMPETITION"],"a":"#9333ea","b":"#581c87","tag":"NATIONAL 2026"},
   "links":[["Guidebook","https://example.com/ideas/guidebook"],["Official Portal","https://example.com/ideas"]],
   "rounds":[
    {"name":"Registration","start":"2026-10-01","end":"2026-10-15","label":"1–15 Oct 2026","desc":"Registered and submitted the EduLoop team profile.","tasks":[["Register team",1],["Upload team profile",1]]},
    {"name":"Round 1 · Preliminary","start":"2026-10-16","end":"2026-11-05","label":"16 Oct – 5 Nov 2026","desc":"Business-plan proposal passed to the semifinal.","tasks":[["Write 10-page proposal",1],["Market sizing",1]],"result":"qualified"},
    {"name":"Round 2 · Semifinal","start":"2026-12-01","end":"2026-12-20","label":"1–20 Dec 2026","desc":"Building the financial model and collecting partner letters.","tasks":[["Finish unit economics",0],["Get 2 partner letters of intent",0],["Draft go-to-market plan",1]],"result":"pending"},
    {"name":"Round 3 · Grand Final","start":"2027-01-23","end":"2027-01-23","label":"23 Jan 2027","desc":"Final pitch to investors and judges.","tasks":[["Pitch deck v1",0],["Q&A rehearsal",0]]}]},
  {"title":"Asia-Pacific Designathon","organizer":"APAC Design Council","category":"Product Design Jam","level":"international","ratio":"1:1",
   "description":"Tenang, a wellbeing companion for commuters with glanceable micro-interventions. Round 1 asks for a problem brief, research plan and concept board.",
   "poster":{"lines":["ASIA-PACIFIC","DESIGN","ATHON"],"a":"#0369a1","b":"#4c1d95","tag":"INTERNATIONAL 2026"},
   "links":[["Guidebook","https://example.com/designathon/guidebook"],["Official Portal","https://example.com/designathon"]],
   "rounds":[
    {"name":"Registration","start":"2026-11-10","end":"2026-11-30","label":"10–30 Nov 2026","desc":"Registered as an individual designer.","tasks":[["Register",1],["Choose the commuter-wellbeing brief",1]]},
    {"name":"Round 1 · Preliminary","start":"2026-12-01","end":"2026-12-15","label":"1–15 Dec 2026","desc":"Writing the problem brief and concept board.","tasks":[["Problem brief",1],["Research plan",0],["Low-fi concept board",0]],"result":"pending"},
    {"name":"Round 2 · Semifinal","start":"2027-01-12","end":"2027-01-13","label":"12–13 Jan 2027","desc":"Prototype round with mentor feedback.","tasks":[["Mid-fi prototype",0]]},
    {"name":"Round 3 · Grand Final","start":"2027-02-20","end":"2027-02-20","label":"20 Feb 2027","desc":"Final presentation round.","tasks":[["Final pitch",0]]}]}
  ]$json$;
  comp jsonb; rnd jsonb; lnk jsonb; tsk jsonb;
  mid uuid; cid uuid; rid uuid; regid uuid; i int; j int; k int; lastdate date;
begin
  if exists (select 1 from public.competitions) or exists (select 1 from public.members) then
    raise notice 'CompeTrack seed skipped: database is not empty';
    return;
  end if;

  perform set_config('competrack.skip_recompute', 'on', true);
  insert into public.members (full_name, notes) values ('Nia', 'Imported from the original competition timeline.') returning id into mid;

  for i in 0 .. jsonb_array_length(data) - 1 loop
    comp := data -> i;
    insert into public.competitions (title, organizer, category, level, description, ratio, registration_deadline,
                                     poster_lines, poster_color_a, poster_color_b, poster_tag)
    values (comp ->> 'title', comp ->> 'organizer', comp ->> 'category', comp ->> 'level', comp ->> 'description', comp ->> 'ratio',
            (comp -> 'rounds' -> 0 ->> 'end')::date,
            array(select jsonb_array_elements_text(comp -> 'poster' -> 'lines')),
            comp -> 'poster' ->> 'a', comp -> 'poster' ->> 'b', comp -> 'poster' ->> 'tag')
    returning id into cid;

    for j in 0 .. jsonb_array_length(comp -> 'links') - 1 loop
      lnk := comp -> 'links' -> j;
      insert into public.competition_links (competition_id, label, url, sort_order) values (cid, lnk ->> 0, lnk ->> 1, j + 1);
    end loop;

    for j in 0 .. jsonb_array_length(comp -> 'rounds') - 1 loop
      rnd := comp -> 'rounds' -> j;
      insert into public.competition_rounds (competition_id, name, round_order, is_registration, start_date, end_date, date_label, description)
      values (cid, rnd ->> 'name', j + 1, j = 0, (rnd ->> 'start')::date, (rnd ->> 'end')::date, rnd ->> 'label', rnd ->> 'desc')
      returning id into rid;
      for k in 0 .. jsonb_array_length(rnd -> 'tasks') - 1 loop
        tsk := rnd -> 'tasks' -> k;
        insert into public.round_tasks (round_id, label, done, sort_order) values (rid, tsk ->> 0, (tsk ->> 1)::int = 1, k + 1);
      end loop;
    end loop;

    insert into public.registrations (competition_id, member_id) values (cid, mid) returning id into regid;
    perform public._recompute_progress(regid);   -- registration round qualified, first real round unlocked

    -- replay Nia's original outcomes through the progression engine
    for j in 1 .. jsonb_array_length(comp -> 'rounds') - 1 loop
      rnd := comp -> 'rounds' -> j;
      if rnd ? 'result' then
        select id into rid from public.competition_rounds where competition_id = cid and round_order = j + 1;
        perform public._apply_decision(regid, rid, rnd ->> 'result', rnd ->> 'note');
      end if;
    end loop;
    if comp ? 'final_result' then
      update public.registrations set final_result = comp ->> 'final_result' where id = regid;
    end if;
  end loop;

  perform set_config('competrack.skip_recompute', 'off', true);
end
$seed$;
