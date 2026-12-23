-- A sample team for Apple's app reviewer to sign in to. Everyone and everything in it is made up.
-- 1. Supabase > Authentication > Sign In / Providers > Phone > Test Phone Numbers and OTPs: add 15555550100=482913
--    (keep your other test numbers, separated by commas) and set its expiry a few months out.
-- 2. Paste all of this into SQL Editor and press Run. Run it again any time to start the sample team fresh.
do $$
declare
  c uuid; mi uuid; boys uuid; girls uuid;
  boss uuid; sam uuid; marcus uuid; hannah uuid;
  chat_all uuid; p uuid;
begin
  delete from public.churches where name = 'Riverside Church (sample)';
  insert into public.churches (name, org_type, status, plan, features)
    values ('Riverside Church (sample)', 'church', 'approved', 'team', '{"texts": false, "assistant": false}') returning id into c;
  insert into public.ministries (church_id, name) values (c, 'Student Ministries') returning id into mi;
  insert into public.groups (church_id, ministry_id, name, division, sort) values (c, mi, 'HS Boys', 'High School', 1) returning id into boys;
  insert into public.groups (church_id, ministry_id, name, division, sort) values (c, mi, 'HS Girls', 'High School', 2) returning id into girls;

  -- The reviewer signs in as Alex, the admin. Jordan is a second admin, so deleting Alex's account leaves the team in place.
  insert into public.members (church_id, name, phone, role, title) values (c, 'Alex Reviewer', '15555550100', 'admin', 'Student pastor') returning id into boss;
  insert into public.members (church_id, name, email, role, title, color) values (c, 'Jordan Lee', 'jordan@example.com', 'admin', 'Church office', '#1d7f53');
  insert into public.members (church_id, name, email, role, title, group_id, color) values (c, 'Sam Carter', 'sam@example.com', 'coordinator', 'HS guys coordinator', boys, '#a26c00') returning id into sam;
  insert into public.members (church_id, name, email, role, title, group_id, color, availability) values (c, 'Marcus Reed', 'marcus@example.com', 'leader', '9th grade guys', boys, '#c8352a', 'Every Wednesday') returning id into marcus;
  insert into public.members (church_id, name, email, role, title, group_id, color, availability) values (c, 'Hannah Brooks', 'hannah@example.com', 'leader', '10th grade girls', girls, '#7a3fc8', 'Every Wednesday') returning id into hannah;

  insert into public.checkins (church_id, member_id, by_member_id, topic, summary, follow_up, created_at) values
    (c, marcus, boss, 'Coffee after church', 'Marcus is enjoying his group and feels ready to lead the discussion on his own.', 'Send him the retreat dates', now() - interval '6 days'),
    (c, hannah, boss, 'Phone call', 'Hannah has two new girls in her group and would like a co-leader.', 'Ask around for a co-leader', now() - interval '20 days');

  insert into public.problems (church_id, from_member_id, title, what, who, help, urgency, created_at)
    values (c, marcus, 'Need a bigger room', 'Our group grew to 14 and we no longer fit in room 12.', '9th grade guys', 'Could we swap rooms before Wednesday?', 'Soon', now() - interval '1 day') returning id into p;
  insert into public.problem_replies (church_id, problem_id, by_member_id, body) values (c, p, sam, 'Good problem to have! I''ll check if the gym side room is open.');
  insert into public.problems (church_id, from_member_id, title, what, who, help, urgency, created_at)
    values (c, hannah, 'Looking for a co-leader', 'With two new girls joining, a second leader would help.', '10th grade girls', 'Is anyone available on Wednesdays?', 'Normal', now() - interval '3 days');

  insert into public.wins (church_id, by_member_id, body, created_at) values
    (c, hannah, 'Every girl in our group shared something tonight. First time that has happened!', now() - interval '2 days'),
    (c, marcus, 'Two guys brought friends this week, and both friends want to come back.', now() - interval '5 days');

  insert into public.chats (church_id, kind, name) values (c, 'all', 'Everyone') returning id into chat_all;
  insert into public.chat_messages (chat_id, church_id, by_member_id, body, created_at) values
    (chat_all, c, sam, 'Doors open at 6 on Wednesday. Can everyone be there by 5:45?', now() - interval '5 hours'),
    (chat_all, c, hannah, 'I''ll be there. Bringing snacks!', now() - interval '4 hours'),
    (chat_all, c, marcus, 'Same here.', now() - interval '3 hours');

  insert into public.tasks (church_id, title, assignee_member_id, due_date, created_by) values
    (c, 'Print retreat forms', sam, current_date + 3, boss), (c, 'Call the two new families', boss, current_date + 1, boss);
  insert into public.events (church_id, title, starts_on, time_label, place, created_by) values
    (c, 'Leader training night', current_date + 9, '6:30–8:00 PM', 'Student room', boss), (c, 'Winter retreat', current_date + 40, 'All weekend', 'Camp Pinewood', boss);
  insert into public.goals (church_id, title, current, target, unit, category) values
    (c, 'Students in a small group', 42, 60, 'students', 'Growth'), (c, 'Leaders trained', 6, 10, 'leaders', 'Leaders');
  insert into public.students (church_id, name, grade, leader_member_id, group_id) values
    (c, 'Student One', '9', marcus, boys), (c, 'Student Two', '9', marcus, boys), (c, 'Student Three', '9', marcus, boys),
    (c, 'Student Four', '10', hannah, girls), (c, 'Student Five', '10', hannah, girls);
  insert into public.packs (church_id, series, week, title, scripture, opener, questions, closing, for_date, created_by) values
    (c, 'Following Jesus', 2, 'Learning to listen', 'James 1:19', 'Tell about a time someone really listened to you.',
     array['Why is listening harder than talking?', 'Who in your life needs you to listen this week?'], 'Pray for one person by name.', current_date + 7, boss);
end $$;
