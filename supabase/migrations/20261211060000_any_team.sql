-- Kinector is for any team, not only churches. ("churches" is the account table's
-- historical name: each row is one organization's private account.)

alter table public.churches add column org_type text not null default 'church'
  check (org_type in ('church', 'school', 'sports', 'nonprofit', 'business', 'other'));

-- Texting lists: schools and churches split by Middle School / High School;
-- every other kind of team texts everyone on the roster, or all their families.
alter table public.sms_messages drop constraint sms_messages_lists_check;
alter table public.sms_messages add constraint sms_messages_lists_check
  check (lists <@ array['hs_students', 'hs_parents', 'ms_students', 'ms_parents', 'all_students', 'all_parents']);

create or replace function public.sms_audience(c uuid, pick text[])
returns table (phone text, list text, ok boolean, opted_out boolean)
language sql stable as $$
  with people as (
    select coalesce(public.student_division(s.grade, g.division), 'other') as div, 'students' as who, sc.student_phone as phone
    from public.students s join public.student_contacts sc on sc.student_id = s.id
    left join public.groups g on g.id = s.group_id
    where s.church_id = c and s.active
    union all
    select coalesce(public.student_division(s.grade, g.division), 'other'), 'parents', p.phone
    from public.students s join public.student_contacts sc on sc.student_id = s.id
    left join public.groups g on g.id = s.group_id
    cross join lateral (values (sc.parent_phone), (sc.parent2_phone)) as p(phone)
    where s.church_id = c and s.active
  ), picked as (
    select p.phone, case when (p.div || '_' || p.who) = any (pick) then p.div || '_' || p.who else 'all_' || p.who end as list
    from people p
    where p.phone <> '' and ((p.div || '_' || p.who) = any (pick) or ('all_' || p.who) = any (pick))
  )
  select distinct on (p.phone) p.phone, p.list, coalesce(k.opted_in, false), coalesce(not k.opted_in, false)
  from picked p
  left join public.sms_consent k on k.church_id = c and k.phone = p.phone
  order by p.phone, p.list
$$;

-- Starting a new account: the kind of team decides the starting groups.
create or replace function public.create_church(church_name text, ministry_name text, my_name text, kind text default 'church')
returns uuid language plpgsql security definer set search_path = public as $$
declare
  my_phone text;
  c uuid; m uuid;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  select regexp_replace(coalesce(phone, ''), '\D', '', 'g') into my_phone from auth.users where id = auth.uid();
  if my_phone is null or my_phone = '' then raise exception 'Sign in with a phone number first'; end if;
  insert into public.churches (name, org_type) values (trim(church_name), coalesce(kind, 'church')) returning id into c;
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
  insert into public.members (church_id, user_id, name, phone, role, title, joined_at)
    values (c, auth.uid(), trim(my_name), my_phone, 'admin', 'Admin', now());
  return c;
end $$;
drop function if exists public.create_church(text, text, text);
revoke all on function public.create_church(text, text, text, text) from public, anon;
grant execute on function public.create_church(text, text, text, text) to authenticated;

-- Admins rename, add and open/close groups from the app ("admins manage groups" policy already exists).
