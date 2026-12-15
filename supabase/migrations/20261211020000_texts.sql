-- Group texts to students and parents (they get texts only, never the app).
-- Staff (admin/staff) only. Texts go out through Twilio from the `sms` Edge Function;
-- replies, delivery reports and STOP/START come back through `sms-webhook`.
-- Nobody gets a text unless their number has permission on file, and STOP always wins.

-- ---------------------------------------------------------------------------
-- Church texting settings
-- ---------------------------------------------------------------------------
alter table public.churches
  add column sms_number text check (sms_number ~ '^[0-9]{10,15}$'), -- the church's Twilio number, digits only
  add column timezone text not null default 'America/Chicago';

-- Phone numbers are private, so they live in their own table instead of on the
-- roster that leaders can read. Who sees them: see can_see_contact() below.
alter table public.students drop column parent_name, drop column parent_phone;

-- Staff can let a leader see their own students' family numbers. Off by default.
alter table public.members add column can_see_contacts boolean not null default false;

create or replace function public.guard_contact_access()
returns trigger language plpgsql as $$
begin
  if auth.uid() is not null and new.can_see_contacts is distinct from old.can_see_contacts
     and not public.is_staff(old.church_id) then
    raise exception 'Only staff can change who sees family phone numbers' using errcode = 'insufficient_privilege';
  end if;
  return new;
end $$;
create trigger guard_contact_access before update on public.members
  for each row execute function public.guard_contact_access();

create table public.student_contacts (
  student_id uuid primary key references public.students(id) on delete cascade,
  church_id uuid not null references public.churches(id) on delete cascade,
  student_phone text not null default '' check (student_phone = '' or student_phone ~ '^[0-9]{10,15}$'),
  parent_name text not null default '' check (length(parent_name) <= 80),
  parent_phone text not null default '' check (parent_phone = '' or parent_phone ~ '^[0-9]{10,15}$'),
  parent2_name text not null default '' check (length(parent2_name) <= 80),
  parent2_phone text not null default '' check (parent2_phone = '' or parent2_phone ~ '^[0-9]{10,15}$'),
  updated_at timestamptz not null default now()
);
create index on public.student_contacts (church_id);

-- Permission to text a number. No row = no permission yet.
-- source: 'staff' (permission collected by the church), 'reply' (they texted START or STOP).
create table public.sms_consent (
  church_id uuid not null references public.churches(id) on delete cascade,
  phone text not null check (phone ~ '^[0-9]{10,15}$'),
  opted_in boolean not null,
  source text not null default 'staff' check (source in ('staff', 'reply')),
  updated_by uuid references public.members(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (church_id, phone)
);

-- Someone who texted STOP can only be turned back on by texting START themselves.
create or replace function public.guard_consent()
returns trigger language plpgsql as $$
begin
  if auth.uid() is not null then -- a person in the app (the webhook runs without one)
    if tg_op = 'UPDATE' and old.source = 'reply' and not old.opted_in and new.opted_in then
      raise exception 'This number texted STOP. Only they can turn texts back on, by texting START.'
        using errcode = 'insufficient_privilege';
    end if;
    new.source := 'staff';
    new.updated_by := public.my_member_id(new.church_id);
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger guard_consent before insert or update on public.sms_consent
  for each row execute function public.guard_consent();

-- ---------------------------------------------------------------------------
-- Messages
-- ---------------------------------------------------------------------------
-- A group text (lists) or a one-to-one text (to_phone).
create table public.sms_messages (
  id uuid primary key default gen_random_uuid(),
  church_id uuid not null references public.churches(id) on delete cascade,
  body text not null check (length(body) between 1 and 1000),
  lists text[] not null default '{}' check (lists <@ array['hs_students', 'hs_parents', 'ms_students', 'ms_parents']),
  to_phone text check (to_phone ~ '^[0-9]{10,15}$'),
  send_at timestamptz not null default now(),
  status text not null default 'scheduled' check (status in ('scheduled', 'sending', 'sent', 'failed', 'canceled')),
  error text not null default '',
  recipients int not null default 0,
  delivered int not null default 0,
  failed int not null default 0,
  sent_by uuid references public.members(id) on delete set null,
  created_at timestamptz not null default now(),
  check ((to_phone is null) <> (cardinality(lists) = 0))
);
create index on public.sms_messages (church_id, send_at desc);
create index on public.sms_messages (status, send_at) where status = 'scheduled';

-- One row per phone a message went to; Twilio reports back on each.
create table public.sms_deliveries (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.sms_messages(id) on delete cascade,
  church_id uuid not null references public.churches(id) on delete cascade,
  phone text not null,
  twilio_sid text unique,
  status text not null default 'queued', -- queued, sent, delivered, undelivered, failed
  error_code text not null default '',
  updated_at timestamptz not null default now()
);
create index on public.sms_deliveries (church_id, phone);
create index on public.sms_deliveries (message_id);

-- Texts people send back to the church number.
create table public.sms_inbound (
  id uuid primary key default gen_random_uuid(),
  church_id uuid not null references public.churches(id) on delete cascade,
  from_phone text not null,
  body text not null default '',
  twilio_sid text unique,
  read boolean not null default false,
  received_at timestamptz not null default now()
);
create index on public.sms_inbound (church_id, from_phone, received_at desc);

-- Keep the delivered/failed counts on a message current as reports arrive.
create or replace function public.count_deliveries()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.sms_messages m set
    delivered = (select count(*) from public.sms_deliveries d where d.message_id = m.id and d.status = 'delivered'),
    failed = (select count(*) from public.sms_deliveries d where d.message_id = m.id and d.status in ('failed', 'undelivered'))
  where m.id = new.message_id;
  return null;
end $$;
create trigger count_deliveries after insert or update of status on public.sms_deliveries
  for each row execute function public.count_deliveries();

-- ---------------------------------------------------------------------------
-- Who is on each list. Middle School = grades 6-8, High School = 9-12
-- (or the student's group, when the grade is blank).
-- ---------------------------------------------------------------------------
create or replace function public.student_division(grade text, group_division text)
returns text language sql immutable as $$
  select case
    when substring(grade from '[0-9]+')::int between 6 and 8 then 'ms'
    when substring(grade from '[0-9]+')::int between 9 and 12 then 'hs'
    when group_division ilike 'middle%' then 'ms'
    when group_division ilike 'high%' then 'hs'
  end
$$;

-- Every phone on the chosen lists, once each, with whether it may be texted.
-- security invoker: the privacy rules below decide what a caller can read.
create or replace function public.sms_audience(c uuid, pick text[])
returns table (phone text, list text, ok boolean, opted_out boolean)
language sql stable as $$
  with people as (
    select public.student_division(s.grade, g.division) || '_students' as list, sc.student_phone as phone
    from public.students s join public.student_contacts sc on sc.student_id = s.id
    left join public.groups g on g.id = s.group_id
    where s.church_id = c and s.active
    union all
    select public.student_division(s.grade, g.division) || '_parents', p.phone
    from public.students s join public.student_contacts sc on sc.student_id = s.id
    left join public.groups g on g.id = s.group_id
    cross join lateral (values (sc.parent_phone), (sc.parent2_phone)) as p(phone)
    where s.church_id = c and s.active
  )
  select distinct on (p.phone) p.phone, p.list, coalesce(k.opted_in, false), coalesce(not k.opted_in, false)
  from people p
  left join public.sms_consent k on k.church_id = c and k.phone = p.phone
  where p.phone <> '' and p.list = any (pick)
  order by p.phone, p.list
$$;

-- ---------------------------------------------------------------------------
-- Privacy: only staff (admin/staff) send texts or read replies.
-- ---------------------------------------------------------------------------
alter table public.student_contacts enable row level security;
alter table public.sms_consent enable row level security;
alter table public.sms_messages enable row level security;
alter table public.sms_deliveries enable row level security;
alter table public.sms_inbound enable row level security;

-- Who can read a student's family numbers: staff; coordinators for students in their
-- group; leaders only for their own students, and only if staff approved them.
create or replace function public.can_see_contact(student uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.students s
    join public.members me on me.church_id = s.church_id and me.user_id = auth.uid() and me.active
    where s.id = student and (
      me.role in ('admin', 'staff')
      or (me.role = 'coordinator' and me.group_id is not null and s.group_id = me.group_id)
      or (me.role = 'leader' and me.can_see_contacts and s.leader_member_id = me.id)
    )
  )
$$;
create policy "read contacts" on public.student_contacts for select using (public.can_see_contact(student_id));
create policy "staff add contacts" on public.student_contacts for insert with check (public.is_staff(church_id));
create policy "staff edit contacts" on public.student_contacts for update using (public.is_staff(church_id)) with check (public.is_staff(church_id));
create policy "staff remove contacts" on public.student_contacts for delete using (public.is_staff(church_id));
create policy "staff consent" on public.sms_consent for all
  using (public.is_staff(church_id)) with check (public.is_staff(church_id));
create policy "staff read texts" on public.sms_messages for select using (public.is_staff(church_id));
create policy "staff write texts" on public.sms_messages for insert
  with check (public.is_staff(church_id) and status = 'scheduled' and sent_by = public.my_member_id(church_id));
-- Staff can only cancel a text that hasn't gone out; sending is done by the server.
create policy "staff cancel texts" on public.sms_messages for update
  using (public.is_staff(church_id) and status = 'scheduled')
  with check (public.is_staff(church_id) and status in ('scheduled', 'canceled'));
create policy "staff read deliveries" on public.sms_deliveries for select using (public.is_staff(church_id));
create policy "staff read replies" on public.sms_inbound for select using (public.is_staff(church_id));
create policy "staff mark replies read" on public.sms_inbound for update
  using (public.is_staff(church_id)) with check (public.is_staff(church_id));

-- Staff can also read and set the church's texting number.
create policy "staff update church" on public.churches for update
  using (public.is_staff(id)) with check (public.is_staff(id));
