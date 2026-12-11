-- Privacy-rule tests for Kinector. Runs against plain Postgres with a tiny stand-in
-- for Supabase's auth schema:   npm run test:db   (see scripts/test-db.sh)
\set ON_ERROR_STOP on

-- ---- Stand-in for Supabase auth -------------------------------------------
create schema if not exists auth;
create table if not exists auth.users (id uuid primary key, phone text);
create or replace function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
end $$;

\ir ../migrations/20261211000000_foundation.sql
\ir ../migrations/20261211010000_packs_attendance.sql

grant usage on schema public, auth to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant select on auth.users to authenticated;

-- ---- Fixtures --------------------------------------------------------------
insert into auth.users values
  ('00000000-0000-0000-0000-00000000000a', '15550000001'), -- admin (Kev)
  ('00000000-0000-0000-0000-00000000000b', '15550000002'), -- coordinator, HS Boys (Sam)
  ('00000000-0000-0000-0000-00000000000c', '15550000003'), -- leader, HS Boys (Marcus)
  ('00000000-0000-0000-0000-00000000000d', '15550000004'), -- leader, HS Girls (Hannah)
  ('00000000-0000-0000-0000-00000000000e', '15559999999'); -- other church admin

create or replace function pg_temp.as_user(u text) returns void language sql as
  $$ select set_config('test.uid', u, false) $$;

set role authenticated;

-- Kev starts a church
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select public.create_church('Hope Valley Church', 'Student Ministries', 'Kev') is not null as church_created;

-- Kev invites Sam (coordinator) and two leaders
insert into public.members (church_id, name, phone, role, group_id)
select c.id, 'Sam', '15550000002', 'coordinator', g.id from public.churches c join public.groups g on g.church_id = c.id and g.name = 'HS Boys';
insert into public.members (church_id, name, phone, role, group_id)
select c.id, 'Marcus', '15550000003', 'leader', g.id from public.churches c join public.groups g on g.church_id = c.id and g.name = 'HS Boys';
insert into public.members (church_id, name, phone, role, group_id)
select c.id, 'Hannah', '15550000004', 'leader', g.id from public.churches c join public.groups g on g.church_id = c.id and g.name = 'HS Girls';

-- They sign in and claim their invites
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b'); select count(*) = 1 as sam_claimed from public.claim_membership();
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c'); select count(*) = 1 as marcus_claimed from public.claim_membership();
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d'); select count(*) = 1 as hannah_claimed from public.claim_membership();

-- Marcus raises a problem; Hannah raises one too
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
insert into public.problems (church_id, from_member_id, title, transcript)
select church_id, id, 'Two guys disrupting', 'raw words' from public.members where name = 'Marcus';
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
insert into public.problems (church_id, from_member_id, title, urgency)
select church_id, id, 'Student unsafe at home', 'Urgent' from public.members where name = 'Hannah';

-- Leaders see only their own problems
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
do $$ begin assert (select count(*) from public.problems) = 1, 'Marcus should see only his own problem'; end $$;

-- Every coordinator sees every problem
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$ begin assert (select count(*) from public.problems) = 2, 'Sam (coordinator) should see both problems'; end $$;

-- Sam replies to Marcus -> status moves to In progress
insert into public.problem_replies (church_id, problem_id, by_member_id, body)
select p.church_id, p.id, public.my_member_id(p.church_id), 'I will sit in next week' from public.problems p where p.title = 'Two guys disrupting';
do $$ begin assert (select status from public.problems where title = 'Two guys disrupting') = 'In progress', 'reply should move status'; end $$;

-- Leaders cannot reply to someone else's problem
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
do $$ begin
  begin
    insert into public.problem_replies (church_id, problem_id, by_member_id, body)
    select p.church_id, p.id, (select id from public.members where name = 'Marcus'), 'nosy'
      from public.problems p where p.title = 'Student unsafe at home';
    -- the row is invisible to Marcus, so the select returns nothing; that is also a pass
    assert (select count(*) from public.problem_replies where body = 'nosy') = 0, 'leader replied to hidden problem';
  exception when insufficient_privilege then null; end;
end $$;

-- Leaders cannot change problem status
update public.problems set status = 'Resolved';
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$ begin assert (select count(*) from public.problems where status = 'Resolved') = 0, 'leader must not resolve problems'; end $$;

-- Check-in notes: Kev writes about Marcus and Hannah; Sam (HS Boys) writes about Marcus
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into public.checkins (church_id, member_id, by_member_id, topic, summary)
select church_id, id, public.my_member_id(church_id), 'Coffee', 'Doing well' from public.members where name in ('Marcus', 'Hannah');
insert into public.checkins (church_id, member_id, by_member_id, topic, summary)
select church_id, id, public.my_member_id(church_id), '1:1', 'About Sam' from public.members where name = 'Sam';
do $$ begin assert (select count(*) from public.checkins) = 3, 'staff sees all notes'; end $$;

select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$ begin assert (select count(*) from public.checkins) = 1, 'coordinator sees only notes on leaders in their group'; end $$;
do $$ begin
  begin
    insert into public.checkins (church_id, member_id, by_member_id, topic)
    select church_id, id, (select id from public.members where name = 'Sam'), 'x' from public.members where name = 'Hannah';
    assert false, 'coordinator wrote a note about a leader outside their group';
  exception when insufficient_privilege then null; end;
end $$;

select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
do $$ begin assert (select count(*) from public.checkins) = 0, 'leaders never see notes'; end $$;
do $$ begin assert (select count(*) from public.member_last_connected) = 0, 'leaders never see last connected'; end $$;

-- Leaders can edit their own availability but not their role
update public.members set availability = 'Every other week' where name = 'Marcus';
do $$ begin
  begin
    update public.members set role = 'admin' where name = 'Marcus';
    assert false, 'leader promoted themselves';
  exception when raise_exception then null; end;
end $$;
-- ...and cannot edit anyone else
update public.members set title = 'hacked' where name = 'Hannah';
do $$ begin assert (select title from public.members where name = 'Hannah') <> 'hacked', 'leader edited another member'; end $$;

-- Coordinators can invite leaders but not staff
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$ begin
  begin
    insert into public.members (church_id, name, phone, role)
    select church_id, 'Eve', '15550000077', 'staff' from public.members where name = 'Sam';
    assert false, 'coordinator invited staff';
  exception when insufficient_privilege then null; end;
end $$;

-- Wins are visible to everyone in the church
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
insert into public.wins (church_id, by_member_id, body) select church_id, id, 'Ethan prayed!' from public.members where name = 'Marcus';
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
do $$ begin assert (select count(*) from public.wins) = 1, 'wins visible to whole church'; end $$;


-- ---- Weekly packs ---------------------------------------------------------
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into public.packs (church_id, title, for_date, send_at, audience, created_by)
select c.id, 'Sent to HS Boys', current_date + 3, now() - interval '1 hour', array[g.id], public.my_member_id(c.id)
  from public.churches c join public.groups g on g.church_id = c.id and g.name = 'HS Boys' where c.name = 'Hope Valley Church';
insert into public.packs (church_id, title, for_date, send_at, created_by)
select id, 'Not sent yet', current_date + 10, now() + interval '3 days', public.my_member_id(id) from public.churches where name = 'Hope Valley Church';

select pg_temp.as_user('00000000-0000-0000-0000-00000000000c'); -- Marcus, HS Boys
do $$ begin assert (select count(*) from public.packs) = 1, 'leader sees only sent packs for their group'; end $$;
insert into public.pack_progress (pack_id, member_id, church_id, opened_at)
select p.id, public.my_member_id(p.church_id), p.church_id, now() from public.packs p;
do $$ begin
  begin
    insert into public.packs (church_id, title, for_date, created_by)
    select church_id, 'leader pack', current_date, id from public.members where name = 'Marcus';
    assert false, 'leader created a pack';
  exception when insufficient_privilege then null; end;
end $$;

select pg_temp.as_user('00000000-0000-0000-0000-00000000000d'); -- Hannah, HS Girls
do $$ begin assert (select count(*) from public.packs) = 0, 'HS Girls leader must not see HS Boys pack'; end $$;

select pg_temp.as_user('00000000-0000-0000-0000-00000000000b'); -- Sam sees all packs and progress
do $$ begin
  assert (select count(*) from public.packs) = 2, 'coordinator sees all packs';
  assert (select count(*) from public.pack_progress) = 1, 'coordinator sees who opened';
end $$;

-- ---- Attendance -----------------------------------------------------------
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into public.students (church_id, leader_member_id, name)
select church_id, id, s from public.members, unnest(array['Jake', 'Noah', 'Isaiah']) s where name = 'Marcus';
insert into public.students (church_id, leader_member_id, name)
select church_id, id, 'Ava' from public.members where name = 'Hannah';

select pg_temp.as_user('00000000-0000-0000-0000-00000000000c'); -- Marcus takes attendance
do $$ begin assert (select count(*) from public.students) = 3, 'leader sees only their roster'; end $$;
select public.save_attendance((select id from public.members where name = 'Marcus'), current_date,
  array(select id from public.students where name in ('Jake', 'Noah')), 2) is not null as saved;
select public.save_attendance((select id from public.members where name = 'Marcus'), current_date,
  array(select id from public.students where name = 'Jake'), 1) is not null as resaved;
do $$ begin
  assert (select count(*) from public.attendance_marks) = 1, 'saving again replaces the marks';
  assert (select guests from public.attendance) = 1, 'guests updated';
end $$;
do $$ begin
  begin
    perform public.save_attendance((select id from public.members where name = 'Hannah'), current_date, '{}', 0);
    assert false, 'leader took attendance for another group';
  exception when insufficient_privilege then null; end;
end $$;

select pg_temp.as_user('00000000-0000-0000-0000-00000000000d'); -- Hannah cannot see Marcus's attendance
do $$ begin assert (select count(*) from public.attendance) = 0 and (select count(*) from public.attendance_marks) = 0, 'attendance is per group'; end $$;

select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
do $$ begin assert (select count(*) from public.attendance) = 1, 'staff see all attendance'; end $$;

-- A second church sees nothing from the first
select pg_temp.as_user('00000000-0000-0000-0000-00000000000e');
select public.create_church('Other Church', 'Youth', 'Pat') is not null as other_church_created;
do $$ begin
  assert (select count(*) from public.churches) = 1, 'other church sees only itself';
  assert (select count(*) from public.members) = 1, 'other church sees only its members';
  assert (select count(*) from public.problems) = 0, 'other church sees no problems';
  assert (select count(*) from public.wins) = 0, 'other church sees no wins';
  assert (select count(*) from public.checkins) = 0, 'other church sees no notes';
  assert (select count(*) from public.packs) = 0, 'other church sees no packs';
  assert (select count(*) from public.students) = 0, 'other church sees no students';
end $$;

-- Someone with no invite claims nothing
select pg_temp.as_user('00000000-0000-0000-0000-00000000000e');
do $$ begin assert (select count(*) from public.claim_membership() m where m.name <> 'Pat') = 0, 'no invite, no access'; end $$;

reset role;
select 'ALL PRIVACY TESTS PASSED' as result;
