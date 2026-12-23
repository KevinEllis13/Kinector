-- Privacy-rule tests for Kinector. Runs against plain Postgres with a tiny stand-in
-- for Supabase's auth schema:   npm run test:db   (see scripts/test-db.sh)
\set ON_ERROR_STOP on

-- ---- Stand-in for Supabase auth -------------------------------------------
create schema if not exists auth;
create table if not exists auth.users (id uuid primary key, phone text);
alter table auth.users add column if not exists email text;
create or replace function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if;
end $$;

-- ---- Stand-in for Supabase storage -------------------------------------------
create schema if not exists storage;
create table if not exists storage.buckets (id text primary key, name text, public boolean);
create table if not exists storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
alter table storage.objects enable row level security;

\ir ../migrations/20261211000000_foundation.sql
\ir ../migrations/20261211010000_packs_attendance.sql
\ir ../migrations/20261211020000_texts.sql
\ir ../migrations/20261211030000_chats.sql
\ir ../migrations/20261211040000_photos.sql
\ir ../migrations/20261211050000_tasks_calendar_goals.sql
\ir ../migrations/20261211060000_any_team.sql
\ir ../migrations/20261211070000_goals_custom.sql
\ir ../migrations/20261211080000_focus_questions.sql
\ir ../migrations/20261211090000_assistant.sql
\ir ../migrations/20261211100000_features.sql
\ir ../migrations/20261211110000_table_access.sql
\ir ../migrations/20261211120000_plans.sql
\ir ../migrations/20261211130000_profile_photos.sql
\ir ../migrations/20261211140000_text_allowance.sql
\ir ../migrations/20261211150000_push.sql
\ir ../migrations/20261211160000_owner.sql
\ir ../migrations/20261211170000_billing.sql
\ir ../migrations/20261212000000_auto_approve.sql
\ir ../migrations/20261212010000_premium_tiers.sql
\ir ../migrations/20261212020000_email_sign_in.sql
\ir ../migrations/20261223000000_app_store.sql
\ir ../migrations/20261223000000_app_store.sql

grant usage on schema public, auth, storage to authenticated;
grant select, insert on storage.objects to authenticated;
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
  $$ select set_config('request.jwt.claim.sub', u, false) $$;

set role authenticated;

-- Kev starts a church
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select public.create_church('Hope Valley Church', 'Student Ministries', 'Kev') is not null as church_created;
do $$ begin
  assert (select status from public.churches) = 'approved', 'new teams start right away';
  begin
    update public.churches set status = 'pending';
    raise exception 'admin approved own team';
  exception when raise_exception then
    if sqlerrm = 'admin approved own team' then raise; end if;
  end;
end $$;
reset role;
update public.churches set status = 'approved';
set role authenticated;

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

-- ---- Questions after the weekly video, and this week's focus ----------------
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c'); -- Marcus asks about his pack
insert into public.pack_questions (church_id, pack_id, member_id, body)
select p.church_id, p.id, public.my_member_id(p.church_id), 'How do I handle a student who argues?' from public.packs p;
do $$ begin
  assert (select count(*) from public.pack_questions) = 1, 'leader sees own question';
  update public.pack_questions set answered = true;
  assert not (select answered from public.pack_questions), 'leader cannot mark it answered';
  begin
    insert into public.focus_items (church_id, week_of, body) select church_id, current_date, 'x' from public.members where name = 'Marcus';
    assert false, 'leader set focus';
  exception when insufficient_privilege then null; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d'); -- Hannah can't see it or ask about a pack she can't see
do $$ begin
  assert (select count(*) from public.pack_questions) = 0, 'other leaders cannot read questions';
  begin
    insert into public.pack_questions (church_id, pack_id, member_id, body)
    select c.id, (select id from public.packs where title = 'Sent to HS Boys' limit 1), public.my_member_id(c.id), 'hi' from public.churches c;
    assert false, 'asked about a pack she cannot see';
  exception when insufficient_privilege or not_null_violation then null; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b'); -- Sam (coordinator) does not get them; they go to staff
do $$ begin assert (select count(*) from public.pack_questions) = 0, 'questions go to staff, not coordinators'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a'); -- Kev (staff) reads and answers
do $$ begin
  assert (select count(*) from public.pack_questions) = 1, 'staff see questions';
  update public.pack_questions set answered = true;
  assert (select answered from public.pack_questions), 'staff mark answered';
  begin
    update public.pack_questions set body = 'changed';
    assert false, 'question rewritten';
  exception when raise_exception then null; end;
end $$;
insert into public.focus_items (church_id, week_of, body) select id, current_date, 'Invite a friend to the bonfire' from public.churches;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
do $$ begin assert (select count(*) from public.focus_items) = 1, 'everyone sees the focus'; end $$;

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

-- ---- Group texts: staff only, and STOP always wins ----------------------------
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a'); -- Kev adds phone numbers
insert into public.student_contacts (student_id, church_id, student_phone, parent_name, parent_phone, parent2_phone)
select id, church_id, '1555100000' || row_number() over (order by name), 'Parent', '15552000001', '' from public.students where name in ('Jake', 'Noah');
insert into public.sms_consent (church_id, phone, opted_in) select id, '15551000001', true from public.churches;
insert into public.sms_consent (church_id, phone, opted_in) select id, '15552000001', true from public.churches;
do $$ begin
  assert (select count(*) from public.sms_audience((select id from public.churches), array['hs_parents']) where phone = '15552000001') = 1, 'two kids, one parent: one text';
  assert (select count(*) from public.sms_audience((select id from public.churches), array['hs_students'])) = 2, 'both students listed';
  assert (select count(*) from public.sms_audience((select id from public.churches), array['hs_students']) where ok) = 1, 'only students with permission get it';
  assert (select count(*) from public.sms_audience((select id from public.churches), array['ms_students'])) = 0, 'HS kids not on MS list';
end $$;
insert into public.sms_messages (church_id, body, lists, sent_by)
select id, 'Retreat sign-ups close Friday', array['hs_parents'], public.my_member_id(id) from public.churches;

insert into public.students (church_id, leader_member_id, name)
select church_id, id, 'Ella' from public.members where name = 'Hannah';
insert into public.student_contacts (student_id, church_id, parent_phone)
select id, church_id, '15552000099' from public.students where name = 'Ella';

select pg_temp.as_user('00000000-0000-0000-0000-00000000000b'); -- Sam (HS Boys coordinator): his group's numbers only, no texts
do $$ begin
  assert (select count(*) from public.student_contacts) = 2, 'coordinator sees numbers for his group only';
  begin
    update public.members set can_see_contacts = true where name = 'Marcus';
  exception when insufficient_privilege then null; end;
  assert not (select can_see_contacts from public.members where name = 'Marcus'), 'coordinator approved a leader for numbers';
  assert (select count(*) from public.sms_messages) = 0, 'coordinator cannot see texts';
  assert (select count(*) from public.sms_consent) = 0, 'coordinator cannot see permissions';
  assert (select count(*) from public.sms_audience((select id from public.churches), array['hs_parents']) where ok) = 0, 'coordinator cannot see permissions through the audience';
end $$;
do $$ begin
  begin
    insert into public.sms_messages (church_id, body, lists, sent_by)
    select church_id, 'hi', array['hs_students'], id from public.members where name = 'Sam';
    assert false, 'coordinator sent a group text';
  exception when insufficient_privilege then null; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c'); -- Marcus (leader) neither
do $$ begin
  assert (select count(*) from public.student_contacts) = 0, 'leader cannot see phone numbers';
  assert (select count(*) from public.sms_inbound) = 0, 'leader cannot read replies';
  begin
    update public.members set can_see_contacts = true where name = 'Marcus';
  exception when insufficient_privilege then null; end;
  assert not (select can_see_contacts from public.members where name = 'Marcus'), 'leader approved himself';
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
update public.members set can_see_contacts = true where name = 'Marcus';
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
do $$ begin assert (select count(*) from public.student_contacts) = 2, 'approved leader sees his own students'' numbers'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
do $$ begin assert (select count(*) from public.student_contacts) = 0, 'unapproved leader sees none'; end $$;

-- The webhook (no signed-in user) records a STOP; staff cannot turn it back on
reset role;
select set_config('request.jwt.claim.sub', '', false);
update public.sms_consent set opted_in = false, source = 'reply' where phone = '15552000001';
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
do $$ begin
  begin
    update public.sms_consent set opted_in = true where phone = '15552000001';
    assert false, 'staff overrode a STOP';
  exception when insufficient_privilege then null; end;
  assert (select count(*) from public.sms_audience((select id from public.churches), array['hs_parents']) where ok) = 0, 'opted-out parent gets nothing';
  assert (select opted_out from public.sms_audience((select id from public.churches), array['hs_parents']) where phone = '15552000001'), 'shown as opted out';
end $$;
-- Staff can cancel a scheduled text but cannot mark it sent
do $$ begin
  update public.sms_messages set status = 'sent';
  assert (select status from public.sms_messages) = 'scheduled', 'staff cannot mark a text sent';
exception when insufficient_privilege or check_violation then null; end $$;
update public.sms_messages set status = 'canceled';
do $$ begin assert (select status from public.sms_messages) = 'canceled', 'staff can cancel'; end $$;

-- ---- Photos: problem photos follow the problem; win photos are church-wide ------
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d'); -- Hannah adds a photo to her problem
insert into storage.objects (bucket_id, name)
select 'photos', church_id || '/problems/11111111-1111-1111-1111-111111111111.jpg' from public.members where name = 'Hannah';
insert into public.problems (church_id, from_member_id, title, photos)
select church_id, id, 'Broken window', array[church_id || '/problems/11111111-1111-1111-1111-111111111111.jpg'] from public.members where name = 'Hannah';
do $$ begin
  begin
    insert into public.problems (church_id, from_member_id, title, photos)
    select church_id, id, 'sneaky', array[church_id || '/wins/11111111-1111-1111-1111-111111111111.jpg'] from public.members where name = 'Hannah';
    assert false, 'photo from the wrong folder accepted';
  exception when check_violation then null; end;
  assert (select count(*) from storage.objects) = 1, 'Hannah sees her photo';
  begin
    insert into storage.objects (bucket_id, name) values ('photos', 'not-a-church/problems/x.jpg');
    assert false, 'odd path accepted';
  exception when insufficient_privilege then null; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c'); -- Marcus cannot see Hannah's problem photo
do $$ begin assert (select count(*) from storage.objects) = 0, 'other leader cannot see a problem photo'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b'); -- coordinators can
do $$ begin assert (select count(*) from storage.objects) = 1, 'coordinator sees problem photo'; end $$;

-- ---- Tasks: boys and girls apart; leaders only check off ----------------------
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a'); -- Kev assigns one task to each leader
insert into public.tasks (church_id, title, assignee_member_id, created_by)
select church_id, 'Task for ' || name, id, public.my_member_id(church_id) from public.members where name in ('Marcus', 'Hannah');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b'); -- Sam (HS Boys coordinator)
do $$ begin assert (select count(*) from public.tasks) = 1 and (select title from public.tasks) = 'Task for Marcus', 'coordinator sees only his group''s tasks'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c'); -- Marcus
do $$ begin
  assert (select count(*) from public.tasks) = 1, 'leader sees his own task';
  update public.tasks set done = true;
  assert (select done from public.tasks), 'leader checks it off';
  begin
    update public.tasks set title = 'renamed';
    assert false, 'leader renamed a task';
  exception when insufficient_privilege then null; end;
end $$;

-- ---- Team chats: boys and girls groups stay separate ---------------------------
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c'); -- Marcus (HS Boys leader)
select public.ensure_chats((select id from public.churches)) is null as chats_made;
select public.ensure_chats((select id from public.churches)) is null as chats_made_again;
do $$ begin
  assert (select count(*) from public.chats where kind = 'group') = 1, 'leader sees only his group chat';
  assert (select name from public.chats where kind = 'group') = 'HS Boys', 'it is HS Boys';
  assert (select count(*) from public.chats where kind = 'coordinators') = 0, 'leaders do not see coordinators chat';
  assert (select count(*) from public.chats where kind in ('all', 'announcements')) = 2, 'everyone chat and announcements';
end $$;
insert into public.chat_messages (chat_id, church_id, by_member_id, body)
select c.id, c.church_id, public.my_member_id(c.church_id), 'Running late, can someone open the room?' from public.chats c where c.kind = 'group';
do $$ begin
  begin
    insert into public.chat_messages (chat_id, church_id, by_member_id, body)
    select c.id, c.church_id, public.my_member_id(c.church_id), 'hi all' from public.chats c where c.kind = 'announcements';
    assert false, 'leader posted an announcement';
  exception when insufficient_privilege then null; end;
end $$;
select public.open_direct_chat((select id from public.members where name = 'Sam')) is not null as dm_opened;
insert into public.chat_messages (chat_id, church_id, by_member_id, body)
select c.id, c.church_id, public.my_member_id(c.church_id), 'Can we talk about Caleb?' from public.chats c where c.kind = 'direct';

select pg_temp.as_user('00000000-0000-0000-0000-00000000000d'); -- Hannah (HS Girls) sees none of it
do $$ begin
  assert (select count(*) from public.chats where kind = 'group') = 1 and (select name from public.chats where kind = 'group') = 'HS Girls', 'girls leader sees only HS Girls chat';
  assert (select count(*) from public.chat_messages) = 0, 'girls leader cannot read boys chat or the DM';
  assert (select count(*) from public.chats where kind = 'direct') = 0, 'DM is private';
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b'); -- Sam sees his group chat and the DM
do $$ begin
  assert (select count(*) from public.chat_messages) = 2, 'Sam sees boys chat and his DM';
  assert (select count(*) from public.chats where kind = 'coordinators') = 1, 'coordinators chat';
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a'); -- Kev (staff) sees group chats but not others' DMs
do $$ begin
  assert (select count(*) from public.chats where kind = 'group') = 4, 'staff see every group chat';
  assert (select count(*) from public.chat_messages) = 1, 'staff do not read other people''s DMs';
end $$;
insert into public.chat_messages (chat_id, church_id, by_member_id, body)
select c.id, c.church_id, public.my_member_id(c.church_id), 'Retreat forms due Sunday' from public.chats c where c.kind = 'announcements';

-- Goals: only the admin sets them; staff and coordinators log progress
insert into public.goals (church_id, title, target, unit, category, why)
select id, 'Baptisms', 25, 'people', 'Faith steps', 'Celebrate next steps' from public.churches;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b'); -- Sam (coordinator)
insert into public.goal_updates (church_id, goal_id, amount, note)
select church_id, id, 2, 'Two baptized Sunday' from public.goals;
do $$ begin
  assert (select current from public.goals) = 2, 'logging moves the number';
  assert (select member_id from public.goal_updates) = public.my_member_id((select church_id from public.goals)), 'log records who';
  update public.goals set target = 1;
  assert (select target from public.goals) = 25, 'coordinator cannot edit a goal';
  begin
    insert into public.goals (church_id, title, target) select church_id, 'Mine', 5 from public.members limit 1;
    assert false, 'coordinator created a goal';
  exception when insufficient_privilege then null; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c'); -- Marcus (leader)
do $$ begin
  assert (select count(*) from public.goal_updates) = 1, 'leaders can see progress';
  begin
    insert into public.goal_updates (church_id, goal_id, amount) select church_id, id, 5 from public.goals;
    assert false, 'leader logged progress';
  exception when insufficient_privilege then null; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');

-- Settings: only the main admin flips feature switches
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
update public.churches set features = '{"texts": false}' where name = 'Hope Valley Church';
do $$ begin assert (select features->>'texts' from public.churches where name = 'Hope Valley Church') = 'false', 'admin changes settings'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$ begin
  update public.churches set features = '{}';
  assert (select features->>'texts' from public.churches) = 'false', 'coordinator cannot change settings';
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');

-- Plans: not even the main admin can change the plan from the app
do $$ begin
  begin
    update public.churches set plan = 'unlimited', founding = true where name = 'Hope Valley Church';
    raise exception 'admin changed plan';
  exception when raise_exception then
    if sqlerrm = 'admin changed plan' then raise; end if;
  end;
  assert (select plan from public.churches where name = 'Hope Valley Church') = 'free', 'plan stays free';
end $$;

-- Profile photos: people set their own, staff set anyone's, leaders can't set others'
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
update public.members set photo = church_id::text || '/people/11111111-1111-1111-1111-111111111111.jpg' where name = 'Marcus';
update public.members set photo = church_id::text || '/people/22222222-2222-2222-2222-222222222222.jpg' where name = 'Hannah';
do $$ begin
  assert (select photo from public.members where name = 'Marcus') like '%/people/1111%', 'leader sets own photo';
  assert (select photo from public.members where name = 'Hannah') is null, 'leader cannot set someone else''s photo';
  assert public.can_see_photo((select photo from public.members where name = 'Marcus')), 'team sees profile photos';
  assert public.can_add_photo((select church_id::text from public.members where name = 'Marcus') || '/people/33333333-3333-3333-3333-333333333333.jpg'), 'member can upload a profile photo';
  begin
    update public.members set photo = 'elsewhere/people/x.jpg' where name = 'Marcus';
    raise exception 'bad path saved';
  exception when raise_exception then
    if sqlerrm = 'bad path saved' then raise; end if;
  end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
update public.members set photo = church_id::text || '/people/22222222-2222-2222-2222-222222222222.jpg' where name = 'Hannah';
do $$ begin assert (select photo from public.members where name = 'Hannah') is not null, 'staff set a leader''s photo'; end $$;

-- Text allowance: staff can't mark how many texts a message uses; Free has none; Growth has 1,500
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into public.sms_messages (church_id, body, lists, sent_by, texts)
select id, 'Allowance test', '{hs_parents}', public.my_member_id(id), 999 from public.churches where name = 'Hope Valley Church';
do $$ begin
  assert (select texts from public.sms_messages where body = 'Allowance test') = 0, 'staff cannot set texts used';
  assert (select allowance from public.text_usage((select id from public.churches where name = 'Hope Valley Church'))) = 0, 'free plan has no texts';
  begin
    update public.churches set texts_per_month = 99999;
    raise exception 'admin changed allowance';
  exception when raise_exception then
    if sqlerrm = 'admin changed allowance' then raise; end if;
  end;
end $$;
reset role;
update public.churches set plan = 'growth' where name = 'Hope Valley Church';
update public.sms_messages set texts = 300, status = 'sent' where body = 'Allowance test';
set role authenticated;
do $$ declare u record; begin
  select * into u from public.text_usage((select id from public.churches where name = 'Hope Valley Church'));
  assert u.allowance = 2500 and u.used = 300, format('growth usage %s of %s', u.used, u.allowance);
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000e');
do $$ begin assert (select count(*) from public.text_usage((select id from public.churches where name = 'Hope Valley Church' limit 1))) = 0, 'other teams cannot see usage'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');

-- Phone notifications: only the author can trigger them, and only people who can see it hear about it
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
insert into public.push_subscriptions (endpoint, member_id, church_id, p256dh, auth)
select 'https://push.example/marcus', id, church_id, 'k', 'a' from public.members where name = 'Marcus';
do $$ begin
  assert (select count(*) from public.push_subscriptions) = 1, 'sees own subscription';
  begin
    insert into public.push_subscriptions (endpoint, member_id, church_id, p256dh, auth)
    select 'https://push.example/fake', id, church_id, 'k', 'a' from public.members where name = 'Hannah';
    raise exception 'saved for someone else';
  exception when insufficient_privilege then null;
  end;
  assert (select count(*) from public.push_keys) = 0, 'nobody in the app can read the push keys';
  begin
    perform * from public.push_targets('problem', gen_random_uuid(), auth.uid());
    raise exception 'called push_targets';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
do $$ declare p uuid; begin
  select id into p from public.problems where title = 'Two guys disrupting';
  assert (select string_agg(m.name, ',' order by m.name) from public.push_targets('problem', p, '00000000-0000-0000-0000-00000000000c') t join public.members m on m.id = t.member_id) = 'Kev,Sam',
    'new problem goes to staff and coordinators, not the author or other leaders';
  assert (select count(*) from public.push_targets('problem', p, '00000000-0000-0000-0000-00000000000d')) = 0, 'only the author can send it';
end $$;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');

-- A second church sees nothing from the first
select pg_temp.as_user('00000000-0000-0000-0000-00000000000e');
select public.create_church('Lakeside Tigers', 'Basketball', 'Pat', 'sports') is not null as other_church_created;
do $$ begin
  assert (select org_type from public.churches) = 'sports', 'team type saved';
  assert (select string_agg(name, ',' order by sort) from public.groups) = 'Varsity,JV', 'sports teams get Varsity and JV';
end $$;
do $$ begin
  assert (select count(*) from public.churches) = 1, 'other church sees only itself';
  assert (select count(*) from public.members) = 1, 'other church sees only its members';
  assert (select count(*) from public.problems) = 0, 'other church sees no problems';
  assert (select count(*) from public.wins) = 0, 'other church sees no wins';
  assert (select count(*) from public.checkins) = 0, 'other church sees no notes';
  assert (select count(*) from public.packs) = 0, 'other church sees no packs';
  assert (select count(*) from public.students) = 0, 'other church sees no students';
  assert (select count(*) from public.student_contacts) = 0, 'other church sees no numbers';
  assert (select count(*) from public.sms_messages) = 0, 'other church sees no texts';
  assert (select count(*) from public.chat_messages) = 0, 'other church sees no chats';
  assert (select count(*) from storage.objects) = 0, 'other church sees no photos';
  assert (select count(*) from public.goal_updates) = 0, 'other church sees no goal progress';
  assert (select count(*) from public.pack_questions) = 0, 'other church sees no questions';
  assert (select count(*) from public.focus_items) = 0, 'other church sees no focus';
  assert not public.can_see_photo((select '00000000-0000-0000-0000-000000000000/people/11111111-1111-1111-1111-111111111111.jpg')), 'no stray photos';
end $$;

-- Billing: only Stripe (the server) can change billing details
do $$ begin
  begin
    update public.churches set billing_status = 'active', stripe_subscription = 'sub_fake';
    raise exception 'admin faked billing';
  exception when raise_exception then
    if sqlerrm = 'admin faked billing' then raise; end if;
  end;
end $$;

-- Email sign-in: an invite with only an email is claimed by signing in with that email
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into public.members (church_id, name, email, role)
select id, 'Erin', 'Erin@Example.com', 'leader' from public.churches where name = 'Hope Valley Church';
reset role;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000f1', 'erin@example.com');
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000f1');
do $$ begin
  assert (select count(*) from public.claim_membership() where name = 'Erin') = 1, 'email invite claimed by email sign-in';
  begin
    update public.members set email = 'hacker@example.com' where name = 'Erin';
    raise exception 'leader changed own email';
  exception when raise_exception then
    if sqlerrm = 'leader changed own email' then raise; end if;
  end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000e');

-- Owner console: Kinector's owner approves teams and answers help; nobody else can
do $$ begin
  assert (select status from public.churches) = 'approved', 'new team starts right away';
  assert (select count(*) from public.access_requests) = 0, 'teams cannot see website requests';
  begin perform * from public.owner_teams(); raise exception 'non-owner listed teams';
  exception when raise_exception then if sqlerrm = 'non-owner listed teams' then raise; end if; end;
end $$;
insert into public.help_requests (church_id, member_id, body)
select church_id, id, 'How do I invite my coaches?' from public.members where name = 'Pat';
do $$ begin
  begin
    insert into public.help_replies (request_id, from_owner, body) select id, true, 'fake owner' from public.help_requests;
    raise exception 'pretended to be owner';
  exception when insufficient_privilege then null;
  end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
do $$ begin assert (select count(*) from public.help_requests) = 0, 'others cannot see someone''s help question'; end $$;
reset role;
insert into public.platform_owners (user_id) values ('00000000-0000-0000-0000-00000000000a');
insert into public.access_requests (name, team, email) values ('Jo', 'Grace Church', 'jo@example.com');
do $$ begin
  assert (select count(*) from public.help_push_targets('help', (select id from public.help_requests), '00000000-0000-0000-0000-00000000000e')) = 1, 'owner hears about help questions';
  assert (select count(*) from public.help_push_targets('help', (select id from public.help_requests), '00000000-0000-0000-0000-00000000000c')) = 0, 'only the asker triggers it';
end $$;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
do $$ begin
  assert public.is_owner(), 'Kev is owner';
  assert (select count(*) from public.owner_teams()) = 2, 'owner sees every team';
  assert (select people from public.owner_teams() where name = 'Lakeside Tigers') = 1, 'owner sees team size';
  assert (select count(*) from public.access_requests) = 1, 'owner sees website requests';
  assert (select count(*) from public.help_requests) = 1, 'owner sees help questions';
end $$;
update public.churches set status = 'declined' where name = 'Lakeside Tigers';
do $$ begin assert (select status from public.churches where name = 'Lakeside Tigers') = 'declined', 'owner can turn a team off'; end $$;
update public.churches set status = 'approved', plan = 'starter' where name = 'Lakeside Tigers';
insert into public.help_replies (request_id, from_owner, name, body) select id, true, 'Kevin', 'Go to Leaders and tap Invite.' from public.help_requests;
do $$ begin
  assert (select status from public.churches where name = 'Lakeside Tigers') = 'approved', 'owner approved the team';
  assert (select status from public.help_requests) = 'answered', 'owner reply marks it answered';
  assert (select asker_name || '@' || team_name from public.help_requests) = 'Pat@Lakeside Tigers', 'owner sees who asked';
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000e');
do $$ begin
  assert (select status from public.churches) = 'approved', 'team sees it was approved';
  assert (select count(*) from public.help_replies where from_owner) = 1, 'asker sees the owner''s answer';
end $$;

-- Someone with no invite claims nothing
select pg_temp.as_user('00000000-0000-0000-0000-00000000000e');
do $$ begin assert (select count(*) from public.claim_membership() m where m.name <> 'Pat') = 0, 'no invite, no access'; end $$;

-- ---- App Store update: reports, blocks, language, deleting an account --------
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c'); -- Marcus
select public.ensure_chats((select id from public.churches)) is null as chats_ready;
insert into public.chat_messages (id, chat_id, church_id, by_member_id, body)
select '10000000-0000-0000-0000-000000000001', c.id, c.church_id, public.my_member_id(c.church_id), 'Something mean' from public.chats c where c.kind = 'all';
do $$ begin
  begin
    insert into public.wins (church_id, by_member_id, body) select id, public.my_member_id(id), 'This is bullshit!' from public.churches;
    raise exception 'offensive post went through';
  exception when check_violation then null; end;
  insert into public.wins (church_id, by_member_id, body) select id, public.my_member_id(id), 'Scunthorpe kids assessed great' from public.churches;
end $$;

select pg_temp.as_user('00000000-0000-0000-0000-00000000000d'); -- Hannah
insert into public.content_reports (id, church_id, reporter_member_id, kind, item, reason, excerpt)
select '20000000-0000-0000-0000-000000000001', id, public.my_member_id(id), 'chat', '10000000-0000-0000-0000-000000000001', 'Bullying', 'made up words' from public.churches;
insert into public.member_blocks (church_id, member_id, blocked_member_id)
select c.id, public.my_member_id(c.id), m.id from public.churches c join public.members m on m.church_id = c.id and m.name = 'Marcus';
do $$ begin
  assert (select count(*) from public.content_reports) = 0, 'leaders do not see reports';
  begin
    insert into public.content_reports (church_id, reporter_member_id, kind, item, reason)
      select id, public.my_member_id(id), 'chat', gen_random_uuid(), 'x' from public.churches;
    raise exception 'reported nothing';
  exception when check_violation then null; end;
  begin
    perform public.resolve_report('20000000-0000-0000-0000-000000000001', true);
    raise exception 'leader resolved a report';
  exception when insufficient_privilege then null; end;
end $$;

select pg_temp.as_user('00000000-0000-0000-0000-00000000000c'); -- Marcus is blocked by Hannah
do $$ declare d uuid; begin
  assert (select count(*) from public.member_blocks) = 0, 'nobody can see who blocked them';
  d := public.open_direct_chat((select id from public.members where name = 'Hannah'));
  begin
    insert into public.chat_messages (chat_id, church_id, by_member_id, body)
      select d, id, public.my_member_id(id), 'hey' from public.churches;
    raise exception 'blocked person sent a direct message';
  exception when insufficient_privilege then null; end;
end $$;
select public.save_phone(repeat('ab', 32)) is null as phone_saved;

reset role;
do $$ begin
  assert (select count(*) from public.report_push_targets('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000d')) >= 1, 'staff hear about a report';
  assert (select count(*) from public.report_push_targets('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000c')) = 0, 'only the reporter triggers it';
end $$;
set role authenticated;

select pg_temp.as_user('00000000-0000-0000-0000-00000000000e'); -- another team's admin
do $$ begin assert (select count(*) from public.content_reports) = 0, 'other teams do not see reports'; end $$;

select pg_temp.as_user('00000000-0000-0000-0000-00000000000a'); -- Kev, admin
do $$ begin
  assert (select excerpt || '/' || about_name from public.content_reports) = 'Something mean/Marcus', 'the report quotes the real message';
  perform public.resolve_report('20000000-0000-0000-0000-000000000001', true);
  assert (select status from public.content_reports) = 'removed', 'report closed';
  assert not exists (select 1 from public.chat_messages where id = '10000000-0000-0000-0000-000000000001'), 'message taken down';
  begin
    perform public.delete_my_account();
    raise exception 'only admin left their team behind';
  exception when raise_exception then
    if sqlerrm not like 'You are the only admin%' then raise; end if;
  end;
end $$;

-- Marcus deletes his account: gone from the team, his problems stay without his name
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select public.delete_my_account() is null as marcus_deleted;
reset role;
do $$ begin
  assert not exists (select 1 from auth.users where phone = '15550000003'), 'login deleted';
  assert not exists (select 1 from public.members where name = 'Marcus' or phone = '15550000003'), 'name and number gone';
  assert exists (select 1 from public.members where name = 'Former member' and not active and user_id is null), 'nameless row kept';
  assert not exists (select 1 from public.push_subscriptions where endpoint like 'apns:%'), 'his phone is forgotten';
  assert exists (select 1 from public.problems p join public.members m on m.id = p.from_member_id where m.name = 'Former member'), 'problems stay with the team';
  assert (select count(*) from public.churches) = 2, 'teams untouched';
end $$;

-- Pat is the only admin of Lakeside Tigers and deletes the team too
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000e');
do $$ begin assert (select name from public.teams_only_i_run()) = 'Lakeside Tigers', 'told which team goes'; end $$;
select public.delete_my_account(true) is null as pat_deleted;
reset role;
do $$ begin
  assert (select count(*) from public.churches) = 1 and not exists (select 1 from public.churches where name = 'Lakeside Tigers'), 'team deleted';
end $$;

-- ---- The sample team for Apple's reviewer: sets up twice, and the reviewer gets in as its admin
\ir ../review/review-team.sql
\ir ../review/review-team.sql
insert into auth.users values ('00000000-0000-0000-0000-0000000000aa', '15555550100');
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000aa');
do $$ begin
  assert (select role::text from public.claim_membership()) = 'admin', 'reviewer is an admin';
  assert (select count(*) from public.churches) = 1, 'reviewer sees only the sample team';
  assert (select count(*) from public.teams_only_i_run()) = 0, 'reviewer can delete the account without losing the team';
  perform public.delete_my_account();
end $$;
reset role;
do $$ begin assert (select count(*) from public.members where name = 'Former member' and email is null) = 2, 'reviewer deleted'; end $$;

select 'ALL PRIVACY TESTS PASSED' as result;
