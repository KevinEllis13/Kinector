-- Kinector update 5: new teams are approved automatically, and the new premium plans. Paste into Supabase > SQL Editor and press Run. Safe to run more than once.

-- New teams no longer wait for approval: they can use Kinector as soon as they sign up.
-- The owner can still turn a team off ("declined") from the owner console.
alter table public.churches alter column status set default 'approved';
update public.churches set status = 'approved' where status = 'pending';

-- Starting a team: it's approved right away (Kevin can still turn a team off in the owner console).
create or replace function public.create_church(church_name text, ministry_name text, my_name text, kind text default 'church')
returns uuid language plpgsql security definer set search_path = public as $$
declare
  my_phone text;
  c uuid; m uuid;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  select regexp_replace(coalesce(phone, ''), '\D', '', 'g') into my_phone from auth.users where id = auth.uid();
  if my_phone is null or my_phone = '' then raise exception 'Sign in with a phone number first'; end if;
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
  insert into public.members (church_id, user_id, name, phone, role, title, joined_at)
    values (c, auth.uid(), trim(my_name), my_phone, 'admin', 'Admin', now());
  return c;
end $$;
revoke all on function public.create_church(text, text, text, text) from public, anon;
grant execute on function public.create_church(text, text, text, text) to authenticated;

-- Premium pricing (Kevin, 2026-12-12): Free, Starter, Team, Growth, Church, Enterprise.
-- "Unlimited" becomes "Church". Keep in step with PLANS and TEXTS in src/lib/plans.ts.
alter table public.churches drop constraint if exists churches_plan_check;
update public.churches set plan = 'church' where plan = 'unlimited';
alter table public.churches add constraint churches_plan_check
  check (plan in ('free', 'starter', 'team', 'growth', 'church', 'enterprise'));

create or replace function public.text_allowance(c uuid)
returns int language sql stable security definer set search_path = public as $$
  select coalesce(texts_per_month, case plan
    when 'growth' then 2500 when 'church' then 6000 when 'enterprise' then 10000 else 0 end)
  from public.churches where id = c and status = 'approved'
$$;

select 'Update 5 done. New teams start right away; new plans are on.' as result;
