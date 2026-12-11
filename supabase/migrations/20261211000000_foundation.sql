-- Kinector foundation schema
-- Multi-tenant: every row belongs to a church. Each church is its own private account.
-- People sign in with their phone number. A "member" row is created when staff invite
-- someone; it is linked to their login the first time they sign in with that number.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------
create type public.member_role as enum ('admin', 'staff', 'coordinator', 'leader');
create type public.problem_status as enum ('New', 'In progress', 'Resolved');
create type public.problem_urgency as enum ('Normal', 'Soon', 'Urgent');

-- ---------------------------------------------------------------------------
-- Tenancy and people
-- ---------------------------------------------------------------------------
create table public.churches (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 120),
  created_at timestamptz not null default now()
);

create table public.ministries (
  id uuid primary key default gen_random_uuid(),
  church_id uuid not null references public.churches(id) on delete cascade,
  name text not null check (length(name) between 1 and 80),
  created_at timestamptz not null default now()
);
create index on public.ministries (church_id);

-- Sub-groups inside a ministry, e.g. "HS Boys", "MS Girls".
create table public.groups (
  id uuid primary key default gen_random_uuid(),
  church_id uuid not null references public.churches(id) on delete cascade,
  ministry_id uuid not null references public.ministries(id) on delete cascade,
  name text not null check (length(name) between 1 and 60),
  division text not null default '', -- e.g. "High School", "Middle School"
  is_open boolean not null default true, -- Middle School groups start closed
  sort int not null default 0,
  created_at timestamptz not null default now()
);
create index on public.groups (church_id);

create table public.members (
  id uuid primary key default gen_random_uuid(),
  church_id uuid not null references public.churches(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  name text not null check (length(name) between 1 and 80),
  phone text not null check (phone ~ '^[0-9]{10,15}$'), -- digits only, with country code (e.g. 15553401193)
  role public.member_role not null default 'leader',
  title text not null default '', -- e.g. "9th grade guys"
  group_id uuid references public.groups(id) on delete set null,
  color text not null default '#2347c8',
  availability text not null default '',
  serving_since date,
  active boolean not null default true,
  invited_by uuid references public.members(id) on delete set null,
  joined_at timestamptz,
  created_at timestamptz not null default now(),
  unique (church_id, phone),
  unique (church_id, user_id)
);
create index on public.members (user_id);

-- ---------------------------------------------------------------------------
-- Helper functions used by the privacy rules (row level security)
-- ---------------------------------------------------------------------------
create or replace function public.my_member_id(c uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select id from public.members where church_id = c and user_id = auth.uid() and active limit 1
$$;

create or replace function public.my_role(c uuid)
returns public.member_role language sql stable security definer set search_path = public as $$
  select role from public.members where church_id = c and user_id = auth.uid() and active limit 1
$$;

create or replace function public.is_member(c uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.members where church_id = c and user_id = auth.uid() and active)
$$;

-- Staff = admin or staff. Oversight = staff or coordinator.
create or replace function public.is_staff(c uuid)
returns boolean language sql stable as $$
  select coalesce(public.my_role(c) in ('admin', 'staff'), false)
$$;

create or replace function public.is_oversight(c uuid)
returns boolean language sql stable as $$
  select coalesce(public.my_role(c) in ('admin', 'staff', 'coordinator'), false)
$$;

-- Can the signed-in person read private check-in notes about this member?
-- Staff: everyone. Coordinators: only leaders in their own group. Leaders: never.
create or replace function public.can_see_notes_about(target uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.members t
    join public.members me on me.church_id = t.church_id and me.user_id = auth.uid() and me.active
    where t.id = target
      and (
        me.role in ('admin', 'staff')
        or (me.role = 'coordinator' and t.role = 'leader' and t.group_id is not null and t.group_id = me.group_id)
      )
  )
$$;

-- ---------------------------------------------------------------------------
-- Check-ins (private conversation notes about a leader)
-- ---------------------------------------------------------------------------
create table public.checkins (
  id uuid primary key default gen_random_uuid(),
  church_id uuid not null references public.churches(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  by_member_id uuid references public.members(id) on delete set null,
  topic text not null default '',
  summary text not null default '',
  follow_up text not null default '',
  created_at timestamptz not null default now()
);
create index on public.checkins (member_id, created_at desc);

-- "Last connected" for every member the signed-in person may see notes about.
create view public.member_last_connected with (security_invoker = true) as
  select member_id, max(created_at) as last_connected_at
  from public.checkins
  group by member_id;

-- ---------------------------------------------------------------------------
-- Problems raised by leaders (seen by that leader, all coordinators and staff)
-- ---------------------------------------------------------------------------
create table public.problems (
  id uuid primary key default gen_random_uuid(),
  church_id uuid not null references public.churches(id) on delete cascade,
  from_member_id uuid not null references public.members(id) on delete cascade,
  title text not null check (length(title) between 1 and 140),
  what text not null default '',
  who text not null default '',
  help text not null default '',
  urgency public.problem_urgency not null default 'Normal',
  status public.problem_status not null default 'New',
  owner_member_id uuid references public.members(id) on delete set null,
  transcript text not null default '', -- what they said, as text (audio is never stored)
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.problems (church_id, created_at desc);

create table public.problem_replies (
  id uuid primary key default gen_random_uuid(),
  church_id uuid not null references public.churches(id) on delete cascade,
  problem_id uuid not null references public.problems(id) on delete cascade,
  by_member_id uuid references public.members(id) on delete set null,
  body text not null check (length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index on public.problem_replies (problem_id, created_at);

-- ---------------------------------------------------------------------------
-- Wins (visible to the whole church account)
-- ---------------------------------------------------------------------------
create table public.wins (
  id uuid primary key default gen_random_uuid(),
  church_id uuid not null references public.churches(id) on delete cascade,
  by_member_id uuid references public.members(id) on delete set null,
  body text not null check (length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index on public.wins (church_id, created_at desc);

create table public.win_cheers (
  win_id uuid not null references public.wins(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  church_id uuid not null references public.churches(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (win_id, member_id)
);

-- ---------------------------------------------------------------------------
-- Tasks, events, goals (screens arrive in a later update; tables are ready)
-- ---------------------------------------------------------------------------
create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  church_id uuid not null references public.churches(id) on delete cascade,
  title text not null check (length(title) between 1 and 200),
  assignee_member_id uuid references public.members(id) on delete set null,
  due_date date,
  done boolean not null default false,
  created_by uuid references public.members(id) on delete set null,
  created_at timestamptz not null default now()
);
create index on public.tasks (church_id, done, due_date);

create table public.events (
  id uuid primary key default gen_random_uuid(),
  church_id uuid not null references public.churches(id) on delete cascade,
  title text not null check (length(title) between 1 and 200),
  starts_on date not null,
  ends_on date,
  time_label text not null default '', -- e.g. "6:30–8:30 PM"
  place text not null default '',
  serving text not null default '',
  created_by uuid references public.members(id) on delete set null,
  created_at timestamptz not null default now()
);
create index on public.events (church_id, starts_on);

create table public.event_rsvps (
  event_id uuid not null references public.events(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  church_id uuid not null references public.churches(id) on delete cascade,
  going boolean not null,
  primary key (event_id, member_id)
);

create table public.goals (
  id uuid primary key default gen_random_uuid(),
  church_id uuid not null references public.churches(id) on delete cascade,
  title text not null,
  current numeric not null default 0,
  target numeric not null check (target > 0),
  unit text not null default '',
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Row level security: nobody sees another church's data, and the privacy rules
-- from the product definition are enforced by the database itself.
-- ---------------------------------------------------------------------------
alter table public.churches enable row level security;
alter table public.ministries enable row level security;
alter table public.groups enable row level security;
alter table public.members enable row level security;
alter table public.checkins enable row level security;
alter table public.problems enable row level security;
alter table public.problem_replies enable row level security;
alter table public.wins enable row level security;
alter table public.win_cheers enable row level security;
alter table public.tasks enable row level security;
alter table public.events enable row level security;
alter table public.event_rsvps enable row level security;
alter table public.goals enable row level security;

-- Churches, ministries, groups: members read; admins edit.
create policy "members read church" on public.churches for select using (public.is_member(id));
create policy "admins edit church" on public.churches for update using (public.my_role(id) = 'admin');
create policy "members read ministries" on public.ministries for select using (public.is_member(church_id));
create policy "admins manage ministries" on public.ministries for all using (public.my_role(church_id) = 'admin') with check (public.my_role(church_id) = 'admin');
create policy "members read groups" on public.groups for select using (public.is_member(church_id));
create policy "admins manage groups" on public.groups for all using (public.my_role(church_id) = 'admin') with check (public.my_role(church_id) = 'admin');

-- Members: everyone in the church sees the team list.
create policy "members read members" on public.members for select using (public.is_member(church_id));
-- Staff invite anyone except admins; coordinators invite leaders.
create policy "invite members" on public.members for insert with check (
  (public.is_staff(church_id) and role <> 'admin')
  or (public.my_role(church_id) = 'admin')
  or (public.my_role(church_id) = 'coordinator' and role = 'leader')
);
-- Staff edit anyone (admins only by admins); people edit their own profile.
create policy "staff edit members" on public.members for update using (
  public.my_role(church_id) = 'admin' or (public.is_staff(church_id) and role <> 'admin')
);
create policy "edit own profile" on public.members for update using (user_id = auth.uid());
create policy "admins remove members" on public.members for delete using (public.my_role(church_id) = 'admin');

-- Non-staff may only change their own name, title, availability and color.
create or replace function public.guard_member_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if; -- service role / SQL editor
  -- Claiming your own invite at first sign-in (see claim_membership)
  if old.user_id is null and new.user_id = auth.uid()
     and new.role = old.role and new.church_id = old.church_id and new.phone = old.phone
     and new.group_id is not distinct from old.group_id and new.active = old.active then
    return new;
  end if;
  if public.is_staff(old.church_id) then
    if new.role = 'admin' and old.role <> 'admin' and public.my_role(old.church_id) <> 'admin' then
      raise exception 'Only an admin can make someone an admin';
    end if;
    if new.church_id <> old.church_id then raise exception 'Cannot move members between churches'; end if;
    return new;
  end if;
  if new.role is distinct from old.role or new.church_id is distinct from old.church_id
     or new.phone is distinct from old.phone or new.user_id is distinct from old.user_id
     or new.group_id is distinct from old.group_id or new.active is distinct from old.active then
    raise exception 'Only staff can change role, group, phone or status';
  end if;
  return new;
end $$;
create trigger guard_member_update before update on public.members
  for each row execute function public.guard_member_update();

-- Check-ins: staff, and coordinators for leaders in their group. Leaders never.
create policy "read notes" on public.checkins for select using (public.can_see_notes_about(member_id));
create policy "write notes" on public.checkins for insert with check (
  public.can_see_notes_about(member_id) and by_member_id = public.my_member_id(church_id)
);
create policy "staff edit notes" on public.checkins for update using (public.is_staff(church_id));
create policy "staff delete notes" on public.checkins for delete using (public.is_staff(church_id));

-- Problems: the leader who raised it, every coordinator, and staff.
create policy "read problems" on public.problems for select using (
  public.is_oversight(church_id) or from_member_id = public.my_member_id(church_id)
);
create policy "raise problems" on public.problems for insert with check (
  from_member_id = public.my_member_id(church_id) and status = 'New' and owner_member_id is null
);
create policy "oversight updates problems" on public.problems for update using (public.is_oversight(church_id));
create policy "staff delete problems" on public.problems for delete using (public.is_staff(church_id));

create policy "read replies" on public.problem_replies for select using (
  exists (select 1 from public.problems p where p.id = problem_id
          and (public.is_oversight(p.church_id) or p.from_member_id = public.my_member_id(p.church_id)))
);
create policy "write replies" on public.problem_replies for insert with check (
  by_member_id = public.my_member_id(church_id)
  and exists (select 1 from public.problems p where p.id = problem_id and p.church_id = problem_replies.church_id
          and (public.is_oversight(p.church_id) or p.from_member_id = public.my_member_id(p.church_id)))
);

-- Wins: whole church reads; anyone posts their own; staff can remove.
create policy "read wins" on public.wins for select using (public.is_member(church_id));
create policy "post wins" on public.wins for insert with check (by_member_id = public.my_member_id(church_id));
create policy "remove wins" on public.wins for delete using (
  public.is_staff(church_id) or by_member_id = public.my_member_id(church_id)
);
create policy "read cheers" on public.win_cheers for select using (public.is_member(church_id));
create policy "cheer" on public.win_cheers for insert with check (member_id = public.my_member_id(church_id));
create policy "uncheer" on public.win_cheers for delete using (member_id = public.my_member_id(church_id));

-- Tasks: oversight sees all; leaders see their own. Oversight assigns; assignee checks off.
create policy "read tasks" on public.tasks for select using (
  public.is_oversight(church_id) or assignee_member_id = public.my_member_id(church_id)
);
create policy "create tasks" on public.tasks for insert with check (public.is_oversight(church_id));
create policy "update tasks" on public.tasks for update using (
  public.is_oversight(church_id) or assignee_member_id = public.my_member_id(church_id)
);
create policy "delete tasks" on public.tasks for delete using (public.is_oversight(church_id));

-- Events and goals: everyone reads; staff manage (coordinators manage events too).
create policy "read events" on public.events for select using (public.is_member(church_id));
create policy "manage events" on public.events for all using (public.is_oversight(church_id)) with check (public.is_oversight(church_id));
create policy "read rsvps" on public.event_rsvps for select using (public.is_member(church_id));
create policy "rsvp" on public.event_rsvps for all using (member_id = public.my_member_id(church_id))
  with check (member_id = public.my_member_id(church_id));
create policy "read goals" on public.goals for select using (public.is_member(church_id));
create policy "manage goals" on public.goals for all using (public.is_staff(church_id)) with check (public.is_staff(church_id));

-- ---------------------------------------------------------------------------
-- Keep a leader's coordinator from editing a problem's original words
-- ---------------------------------------------------------------------------
create or replace function public.guard_problem_update()
returns trigger language plpgsql as $$
begin
  if auth.uid() is not null and (new.from_member_id <> old.from_member_id or new.transcript <> old.transcript
     or new.church_id <> old.church_id) then
    raise exception 'The original problem cannot be changed';
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger guard_problem_update before update on public.problems
  for each row execute function public.guard_problem_update();

-- When a coordinator or staff member replies to a new problem, it moves to In progress.
create or replace function public.reply_moves_problem()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.problems p set status = 'In progress'
   where p.id = new.problem_id and p.status = 'New'
     and exists (select 1 from public.members m where m.id = new.by_member_id and m.role <> 'leader');
  return new;
end $$;
create trigger reply_moves_problem after insert on public.problem_replies
  for each row execute function public.reply_moves_problem();

-- ---------------------------------------------------------------------------
-- Sign-in: link a login to the invite(s) for that phone number
-- ---------------------------------------------------------------------------
create or replace function public.claim_membership()
returns setof public.members language plpgsql security definer set search_path = public as $$
declare
  my_phone text;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  select regexp_replace(coalesce(phone, ''), '\D', '', 'g') into my_phone from auth.users where id = auth.uid();
  if my_phone is null or my_phone = '' then return; end if;
  update public.members
     set user_id = auth.uid(), joined_at = coalesce(joined_at, now())
   where phone = my_phone and user_id is null and active;
  return query select * from public.members where user_id = auth.uid() and active order by created_at;
end $$;

-- Start a new church account. The person signing up becomes its admin.
create or replace function public.create_church(church_name text, ministry_name text, my_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  my_phone text;
  c uuid; m uuid;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  select regexp_replace(coalesce(phone, ''), '\D', '', 'g') into my_phone from auth.users where id = auth.uid();
  if my_phone is null or my_phone = '' then raise exception 'Sign in with a phone number first'; end if;
  insert into public.churches (name) values (trim(church_name)) returning id into c;
  insert into public.ministries (church_id, name) values (c, coalesce(nullif(trim(ministry_name), ''), 'Student Ministries')) returning id into m;
  insert into public.groups (church_id, ministry_id, name, division, is_open, sort) values
    (c, m, 'HS Boys', 'High School', true, 1),
    (c, m, 'HS Girls', 'High School', true, 2),
    (c, m, 'MS Boys', 'Middle School', false, 3),
    (c, m, 'MS Girls', 'Middle School', false, 4);
  insert into public.members (church_id, user_id, name, phone, role, title, joined_at)
    values (c, auth.uid(), trim(my_name), my_phone, 'admin', 'Ministry admin', now());
  return c;
end $$;

revoke all on function public.create_church(text, text, text) from public, anon;
grant execute on function public.create_church(text, text, text) to authenticated;
revoke all on function public.claim_membership() from public, anon;
grant execute on function public.claim_membership() to authenticated;
