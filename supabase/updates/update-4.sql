-- Kinector update 4: owner console (approve teams, early-access requests, help questions)
-- and Stripe billing. Paste all of this into Supabase > SQL Editor and press Run.
-- Safe to run more than once. It makes the person who started the first team (Kevin Ellis) the owner.

-- Owner console: the people who run Kinector itself (Kevin Ellis) approve new teams,
-- read early-access requests from the website, and answer help questions from any team.

create table if not exists public.platform_owners (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.platform_owners enable row level security; -- no policies: read only through is_owner()
revoke all on public.platform_owners from authenticated, anon;

create or replace function public.is_owner()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.platform_owners where user_id = auth.uid())
$$;
revoke all on function public.is_owner() from public, anon;
grant execute on function public.is_owner() to authenticated;

-- New teams wait for approval. Teams that already exist are approved.
alter table public.churches add column if not exists status text not null default 'approved'
  check (status in ('pending', 'approved', 'declined'));
alter table public.churches alter column status set default 'pending';

-- Owners see and manage every team (status and plan); nobody else may change those.
drop policy if exists "owners see all teams" on public.churches;
create policy "owners see all teams" on public.churches for select using (public.is_owner());
drop policy if exists "owners manage teams" on public.churches;
create policy "owners manage teams" on public.churches for update using (public.is_owner()) with check (public.is_owner());

create or replace function public.guard_church_plan()
returns trigger language plpgsql as $$
begin
  if (new.plan is distinct from old.plan or new.founding is distinct from old.founding
      or new.texts_per_month is distinct from old.texts_per_month or new.status is distinct from old.status)
     and current_user in ('authenticated', 'anon') and not public.is_owner() then
    raise exception 'Only Kinector can change a team''s plan or approval';
  end if;
  return new;
end $$;

-- A team that isn't approved has no texts (the texting service checks this allowance).
create or replace function public.text_allowance(c uuid)
returns int language sql stable security definer set search_path = public as $$
  select coalesce(texts_per_month, case plan
    when 'free' then 0 when 'starter' then 0 when 'growth' then 1500 when 'unlimited' then 4000 else 0 end)
  from public.churches where id = c and status = 'approved'
$$;

-- Starting a team: it waits for approval (an owner's own new teams start approved).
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
    values (trim(church_name), coalesce(kind, 'church'), case when public.is_owner() then 'approved' else 'pending' end)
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

-- Every team, for the owner console: who runs it and how big it is.
create or replace function public.owner_teams()
returns table (id uuid, name text, org_type text, status text, plan text, founding boolean, created_at timestamptz,
               admin_name text, admin_phone text, people int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_owner() then raise exception 'Owners only'; end if;
  return query
    select c.id, c.name, c.org_type, c.status, c.plan, c.founding, c.created_at,
           a.name, a.phone, (select count(*)::int from public.members x where x.church_id = c.id and x.active)
    from public.churches c
    left join lateral (select m.name, m.phone from public.members m
                       where m.church_id = c.id and m.role = 'admin' order by m.created_at limit 1) a on true
    order by (c.status = 'pending') desc, c.created_at desc;
end $$;
revoke all on function public.owner_teams() from public, anon;
grant execute on function public.owner_teams() to authenticated;

-- Early-access requests from the website. Saved by the push function (the website has no sign-in).
create table if not exists public.access_requests (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 120),
  team text not null check (length(team) between 1 and 160),
  team_type text not null default '' check (length(team_type) <= 60),
  size text not null default '' check (length(size) <= 40),
  email text not null check (length(email) between 3 and 200),
  phone text not null default '' check (length(phone) <= 40),
  notes text not null default '' check (length(notes) <= 2000),
  status text not null default 'new' check (status in ('new', 'contacted', 'done')),
  created_at timestamptz not null default now()
);
alter table public.access_requests enable row level security;
drop policy if exists "owners see requests" on public.access_requests;
create policy "owners see requests" on public.access_requests for select using (public.is_owner());
drop policy if exists "owners update requests" on public.access_requests;
create policy "owners update requests" on public.access_requests for update using (public.is_owner()) with check (public.is_owner());
drop policy if exists "owners delete requests" on public.access_requests;
create policy "owners delete requests" on public.access_requests for delete using (public.is_owner());

-- Help questions: anyone in a team asks; owners answer. Only the asker and owners see them.
create table if not exists public.help_requests (
  id uuid primary key default gen_random_uuid(),
  church_id uuid not null references public.churches(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  body text not null check (length(body) between 1 and 4000),
  asker_name text not null default '', -- filled in by the database, so owners see who asked
  team_name text not null default '',
  status text not null default 'open' check (status in ('open', 'answered', 'closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists help_requests_member_idx on public.help_requests (member_id);
alter table public.help_requests enable row level security;
drop policy if exists "ask for help" on public.help_requests;
create policy "ask for help" on public.help_requests for insert
  with check (member_id = public.my_member_id(church_id) and status = 'open');
drop policy if exists "see own help or all as owner" on public.help_requests;
create policy "see own help or all as owner" on public.help_requests for select
  using (member_id = public.my_member_id(church_id) or public.is_owner());
drop policy if exists "update own help or any as owner" on public.help_requests;
create policy "update own help or any as owner" on public.help_requests for update
  using (member_id = public.my_member_id(church_id) or public.is_owner())
  with check (member_id = public.my_member_id(church_id) or public.is_owner());

create or replace function public.help_names()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    select m.name, c.name into new.asker_name, new.team_name
      from public.members m join public.churches c on c.id = m.church_id where m.id = new.member_id;
  else
    new.asker_name := old.asker_name; new.team_name := old.team_name;
    new.member_id := old.member_id; new.church_id := old.church_id;
    if not public.is_owner() then new.body := old.body; end if;
  end if;
  return new;
end $$;
drop trigger if exists help_names on public.help_requests;
create trigger help_names before insert or update on public.help_requests
  for each row execute function public.help_names();

create table if not exists public.help_replies (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.help_requests(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  from_owner boolean not null default false,
  name text not null default '' check (length(name) <= 80),
  body text not null check (length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index if not exists help_replies_request_idx on public.help_replies (request_id);
alter table public.help_replies enable row level security;
drop policy if exists "see replies to visible help" on public.help_replies;
create policy "see replies to visible help" on public.help_replies for select
  using (exists (select 1 from public.help_requests h where h.id = request_id));
drop policy if exists "reply to visible help" on public.help_replies;
create policy "reply to visible help" on public.help_replies for insert
  with check (user_id = auth.uid() and from_owner = public.is_owner()
              and exists (select 1 from public.help_requests h where h.id = request_id));

-- A reply moves the question along: owner answered, or the asker wrote back.
create or replace function public.help_reply_status()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.help_requests
     set status = case when new.from_owner then 'answered' else 'open' end, updated_at = now()
   where id = new.request_id;
  return new;
end $$;
drop trigger if exists help_reply_status on public.help_replies;
create trigger help_reply_status after insert on public.help_replies
  for each row execute function public.help_reply_status();

-- Who hears about help questions and replies (used by the push function).
create or replace function public.owner_member_ids()
returns setof uuid language sql stable security definer set search_path = public as $$
  select m.id from public.members m join public.platform_owners o on o.user_id = m.user_id where m.active
$$;
revoke all on function public.owner_member_ids() from public, anon, authenticated;
grant execute on function public.owner_member_ids() to service_role;

create or replace function public.help_push_targets(kind text, item uuid, caller uuid)
returns table (member_id uuid, title text, body text, url text)
language plpgsql stable security definer set search_path = public as $$
declare
  h public.help_requests;
  r public.help_replies;
  asker public.members;
  c public.churches;
begin
  if kind = 'help' then
    select * into h from public.help_requests where id = item;
    select * into asker from public.members where id = h.member_id;
    if asker.user_id is distinct from caller then return; end if;
    select * into c from public.churches where id = h.church_id;
    return query select o, 'Help question · ' || c.name, asker.name || ': ' || left(h.body, 140), '#/owner/help/' || h.id
      from public.owner_member_ids() o;
  elsif kind = 'help_reply' then
    select * into r from public.help_replies where id = item;
    if r.user_id is distinct from caller then return; end if;
    select * into h from public.help_requests where id = r.request_id;
    select * into asker from public.members where id = h.member_id;
    if r.from_owner then
      return query select asker.id, 'Kinector help replied', left(r.body, 140), '#/help';
    else
      return query select o, 'Help reply · ' || asker.name, left(r.body, 140), '#/owner/help/' || h.id
        from public.owner_member_ids() o;
    end if;
  end if;
end $$;
revoke all on function public.help_push_targets(text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.help_push_targets(text, uuid, uuid) to service_role;

grant select, insert, update, delete on public.access_requests, public.help_requests, public.help_replies to authenticated;
grant all on public.access_requests, public.help_requests, public.help_replies, public.platform_owners to service_role;


-- Billing with Stripe. The billing Edge Function starts checkout and, when Stripe says a
-- payment went through (or a subscription ended), sets the team's plan. Nobody in the app
-- can change these columns; only the server's service key can.
alter table public.churches add column if not exists stripe_customer text;
alter table public.churches add column if not exists stripe_subscription text;
alter table public.churches add column if not exists billing_status text not null default 'none'; -- none, active, past_due, canceled
alter table public.churches add column if not exists billing_period text; -- month or year
alter table public.churches add column if not exists paid_until timestamptz;

create or replace function public.guard_church_billing()
returns trigger language plpgsql as $$
begin
  if (new.stripe_customer is distinct from old.stripe_customer
      or new.stripe_subscription is distinct from old.stripe_subscription
      or new.billing_status is distinct from old.billing_status
      or new.billing_period is distinct from old.billing_period
      or new.paid_until is distinct from old.paid_until)
     and current_user in ('authenticated', 'anon') then
    raise exception 'Billing is changed through Stripe';
  end if;
  return new;
end $$;
drop trigger if exists guard_church_billing on public.churches;
create trigger guard_church_billing before update on public.churches
  for each row execute function public.guard_church_billing();


-- Make Kevin Ellis (admin of the first team) the owner, if there's no owner yet.
insert into public.platform_owners (user_id)
select m.user_id from public.members m
join public.churches c on c.id = m.church_id
where m.role = 'admin' and m.user_id is not null
  and not exists (select 1 from public.platform_owners)
order by c.created_at, m.created_at
limit 1
on conflict do nothing;

select 'Update 4 done (owner console + billing). Owner: ' || coalesce((select string_agg(m.name, ', ') from public.platform_owners o join public.members m on m.user_id = o.user_id), 'none yet') as result;
