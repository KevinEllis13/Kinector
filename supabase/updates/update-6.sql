-- Kinector update 6: sign in with an email code (in addition to phone codes).
-- Safe to run more than once. Paste all of it into Supabase > SQL Editor and press Run.

-- Sign in with an email code as well as a phone code. An invite can carry a phone number,
-- an email, or both; signing in with either one claims it.
alter table public.members add column if not exists email text
  check (email is null or email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$');
alter table public.members alter column phone drop not null;
create unique index if not exists members_church_email on public.members (church_id, lower(email)) where email is not null;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'members_phone_or_email') then
    alter table public.members add constraint members_phone_or_email check (phone is not null or email is not null);
  end if;
end $$;

create or replace function public.guard_member_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if; -- service role / SQL editor
  -- Claiming your own invite at first sign-in (see claim_membership)
  if old.user_id is null and new.user_id = auth.uid()
     and new.role = old.role and new.church_id = old.church_id
     and new.phone is not distinct from old.phone and new.email is not distinct from old.email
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
     or new.phone is distinct from old.phone or new.email is distinct from old.email
     or new.user_id is distinct from old.user_id
     or new.group_id is distinct from old.group_id or new.active is distinct from old.active then
    raise exception 'Only staff can change role, group, phone, email or status';
  end if;
  return new;
end $$;

-- Sign-in: link a login to the invite(s) for that phone number or email.
create or replace function public.claim_membership()
returns setof public.members language plpgsql security definer set search_path = public as $$
declare
  my_phone text;
  my_email text;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  select nullif(regexp_replace(coalesce(phone, ''), '\D', '', 'g'), ''), nullif(lower(coalesce(email, '')), '')
    into my_phone, my_email from auth.users where id = auth.uid();
  if my_phone is null and my_email is null then return; end if;
  update public.members
     set user_id = auth.uid(), joined_at = coalesce(joined_at, now())
   where user_id is null and active
     and ((my_phone is not null and phone = my_phone) or (my_email is not null and lower(email) = my_email));
  return query select * from public.members where user_id = auth.uid() and active order by created_at;
end $$;

-- Starting a team works with a phone or an email sign-in.
create or replace function public.create_church(church_name text, ministry_name text, my_name text, kind text default 'church')
returns uuid language plpgsql security definer set search_path = public as $$
declare
  my_phone text;
  my_email text;
  c uuid; m uuid;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  select nullif(regexp_replace(coalesce(phone, ''), '\D', '', 'g'), ''), nullif(lower(coalesce(email, '')), '')
    into my_phone, my_email from auth.users where id = auth.uid();
  if my_phone is null and my_email is null then raise exception 'Sign in first'; end if;
  insert into public.churches (name, org_type, status)
    values (trim(church_name), coalesce(kind, 'church'), 'approved')
    returning id into c;
  insert into public.ministries (church_id, name) values (c, coalesce(nullif(trim(ministry_name), ''), 'Our team')) returning id into m;
  if kind in ('church', 'school') then
    insert into public.groups (church_id, ministry_id, name, division, is_open, sort) values
      (c, m, 'HS Boys', 'High School', true, 1), (c, m, 'HS Girls', 'High School', true, 2),
      (c, m, 'MS Boys', 'Middle School', false, 3), (c, m, 'MS Girls', 'Middle School', false, 4);
  elsif kind = 'sports' then
    insert into public.groups (church_id, ministry_id, name, is_open, sort) values (c, m, 'Varsity', true, 1), (c, m, 'JV', true, 2);
  else
    insert into public.groups (church_id, ministry_id, name, is_open, sort) values (c, m, 'Team A', true, 1), (c, m, 'Team B', true, 2);
  end if;
  insert into public.members (church_id, user_id, name, phone, email, role, title, joined_at)
    values (c, auth.uid(), trim(my_name), my_phone, my_email, 'admin', 'Admin', now());
  return c;
end $$;
revoke all on function public.create_church(text, text, text, text) from public, anon;
grant execute on function public.create_church(text, text, text, text) to authenticated;
