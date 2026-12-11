-- Weekly leader packs and attendance.

-- ---------------------------------------------------------------------------
-- Weekly packs: the guide to lead from, plus that week's video and content.
-- Leaders see a pack once its send time has passed, if it is for their group.
-- ---------------------------------------------------------------------------
create table public.packs (
  id uuid primary key default gen_random_uuid(),
  church_id uuid not null references public.churches(id) on delete cascade,
  series text not null default '',
  week int,
  title text not null check (length(title) between 1 and 140),
  scripture text not null default '',
  opener text not null default '',
  questions text[] not null default '{}',
  activity text not null default '',
  closing text not null default '',
  video_title text not null default '',
  video_url text not null default '' check (video_url = '' or video_url ~* '^https://'),
  files jsonb not null default '[]', -- [{ "name": "...", "url": "https://..." }]
  for_date date not null, -- the night they lead it
  send_at timestamptz not null default now(), -- leaders see it from this time
  audience uuid[] not null default '{}', -- group ids; empty means every leader
  created_by uuid references public.members(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.packs (church_id, for_date desc);

create table public.pack_progress (
  pack_id uuid not null references public.packs(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  church_id uuid not null references public.churches(id) on delete cascade,
  opened_at timestamptz,
  watched_at timestamptz,
  read_at timestamptz,
  primary key (pack_id, member_id)
);

-- Is this pack for the signed-in person, and already sent?
create or replace function public.pack_is_for_me(c uuid, send_time timestamptz, groups_for uuid[])
returns boolean language sql stable security definer set search_path = public as $$
  select send_time <= now() and exists (
    select 1 from public.members m
    where m.church_id = c and m.user_id = auth.uid() and m.active
      and (cardinality(groups_for) = 0 or m.group_id = any (groups_for))
  )
$$;

alter table public.packs enable row level security;
alter table public.pack_progress enable row level security;

create policy "read packs" on public.packs for select using (public.is_oversight(church_id) or public.pack_is_for_me(church_id, send_at, audience));
create policy "write packs" on public.packs for insert with check (public.is_oversight(church_id) and created_by = public.my_member_id(church_id));
create policy "edit packs" on public.packs for update using (public.is_oversight(church_id));
create policy "delete packs" on public.packs for delete using (public.is_oversight(church_id));

create policy "read progress" on public.pack_progress for select using (
  public.is_oversight(church_id) or member_id = public.my_member_id(church_id)
);
create policy "own progress" on public.pack_progress for insert with check (
  member_id = public.my_member_id(church_id)
  and exists (select 1 from public.packs p where p.id = pack_id and p.church_id = pack_progress.church_id)
);
create policy "update own progress" on public.pack_progress for update using (member_id = public.my_member_id(church_id));

create or replace function public.touch_pack()
returns trigger language plpgsql as $$ begin new.updated_at := now(); return new; end $$;
create trigger touch_pack before update on public.packs for each row execute function public.touch_pack();

-- ---------------------------------------------------------------------------
-- Students: names on a roster only. Students never sign in.
-- ---------------------------------------------------------------------------
create table public.students (
  id uuid primary key default gen_random_uuid(),
  church_id uuid not null references public.churches(id) on delete cascade,
  group_id uuid references public.groups(id) on delete set null,
  leader_member_id uuid references public.members(id) on delete set null, -- their small group leader
  name text not null check (length(name) between 1 and 80),
  grade text not null default '',
  school text not null default '',
  parent_name text not null default '',
  parent_phone text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index on public.students (church_id, leader_member_id);

-- One attendance record per small group (leader) per night.
create table public.attendance (
  id uuid primary key default gen_random_uuid(),
  church_id uuid not null references public.churches(id) on delete cascade,
  leader_member_id uuid not null references public.members(id) on delete cascade,
  on_date date not null,
  guests int not null default 0 check (guests between 0 and 500),
  taken_by uuid references public.members(id) on delete set null,
  updated_at timestamptz not null default now(),
  unique (leader_member_id, on_date)
);
create index on public.attendance (church_id, on_date desc);

create table public.attendance_marks (
  attendance_id uuid not null references public.attendance(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  church_id uuid not null references public.churches(id) on delete cascade,
  primary key (attendance_id, student_id)
);

alter table public.students enable row level security;
alter table public.attendance enable row level security;
alter table public.attendance_marks enable row level security;

-- Staff and coordinators see every student; leaders see their own group.
create policy "read students" on public.students for select using (
  public.is_oversight(church_id) or leader_member_id = public.my_member_id(church_id)
);
create policy "manage students" on public.students for all using (public.is_oversight(church_id))
  with check (public.is_oversight(church_id));

create policy "read attendance" on public.attendance for select using (
  public.is_oversight(church_id) or leader_member_id = public.my_member_id(church_id)
);
create policy "take attendance" on public.attendance for insert with check (
  (public.is_oversight(church_id) or leader_member_id = public.my_member_id(church_id))
  and taken_by = public.my_member_id(church_id)
);
create policy "fix attendance" on public.attendance for update using (
  public.is_oversight(church_id) or leader_member_id = public.my_member_id(church_id)
);

create policy "read marks" on public.attendance_marks for select using (
  exists (select 1 from public.attendance a where a.id = attendance_id
          and (public.is_oversight(a.church_id) or a.leader_member_id = public.my_member_id(a.church_id)))
);
create policy "write marks" on public.attendance_marks for all using (
  exists (select 1 from public.attendance a where a.id = attendance_id
          and (public.is_oversight(a.church_id) or a.leader_member_id = public.my_member_id(a.church_id)))
) with check (
  exists (select 1 from public.attendance a join public.students s on s.id = student_id
          where a.id = attendance_id and a.church_id = attendance_marks.church_id and s.church_id = a.church_id
          and (public.is_oversight(a.church_id) or a.leader_member_id = public.my_member_id(a.church_id)))
);

-- Save a whole night's attendance in one step (replaces that night's check marks).
create or replace function public.save_attendance(leader uuid, night date, present uuid[], guest_count int)
returns uuid language plpgsql security invoker set search_path = public as $$
declare
  c uuid; a uuid;
begin
  select church_id into c from public.members where id = leader;
  if c is null then raise exception 'Unknown leader'; end if;
  insert into public.attendance (church_id, leader_member_id, on_date, guests, taken_by)
    values (c, leader, night, greatest(0, guest_count), public.my_member_id(c))
  on conflict (leader_member_id, on_date)
    do update set guests = excluded.guests, taken_by = excluded.taken_by, updated_at = now()
  returning id into a;
  delete from public.attendance_marks where attendance_id = a;
  insert into public.attendance_marks (attendance_id, student_id, church_id)
    select a, s, c from unnest(present) as s;
  return a;
end $$;
revoke all on function public.save_attendance(uuid, date, uuid[], int) from public, anon;
grant execute on function public.save_attendance(uuid, date, uuid[], int) to authenticated;

-- A student's group follows their small group leader's group unless set.
create or replace function public.student_group_from_leader()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.group_id is null and new.leader_member_id is not null then
    select group_id into new.group_id from public.members where id = new.leader_member_id;
  end if;
  return new;
end $$;
create trigger student_group_from_leader before insert or update on public.students
  for each row execute function public.student_group_from_leader();
