-- Kinector update 7: what the App Store needs (report, block, delete account, iPhone notifications).
-- Safe to run more than once. Paste all of it into Supabase > SQL Editor and press Run.

-- What the App Store requires of an app where people post and message:
--   1. Report a message or win, block a person, and keep the worst language out
--   2. Delete your own account from inside the app
--   3. iPhone app notifications (Apple's push service) next to web push
-- Safe to run more than once.

-- ---------------------------------------------------------------------------
-- 1a. Blocking: you stop seeing someone, and neither of you can message the other directly
-- ---------------------------------------------------------------------------
create table if not exists public.member_blocks (
  member_id uuid not null references public.members(id) on delete cascade,
  blocked_member_id uuid not null references public.members(id) on delete cascade,
  church_id uuid not null references public.churches(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (member_id, blocked_member_id),
  check (member_id <> blocked_member_id)
);
alter table public.member_blocks enable row level security;
drop policy if exists "own blocks" on public.member_blocks;
create policy "own blocks" on public.member_blocks for all
  using (member_id = public.my_member_id(church_id))
  with check (member_id = public.my_member_id(church_id)
    and exists (select 1 from public.members m where m.id = blocked_member_id and m.church_id = member_blocks.church_id));

create or replace function public.can_post_chat(chat uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.can_see_chat(chat) and (
    (select kind from public.chats where id = chat) <> 'announcements'
    or public.is_staff((select church_id from public.chats where id = chat))
  ) and not exists (
    select 1 from public.chats c join public.member_blocks b
      on b.member_id::text = any (string_to_array(c.pair, ':'))
     and b.blocked_member_id::text = any (string_to_array(c.pair, ':'))
    where c.id = chat and c.kind = 'direct'
  )
$$;

-- ---------------------------------------------------------------------------
-- 1b. Reports: seen by the team's staff and by Kinector, never by the person reported
-- ---------------------------------------------------------------------------
create table if not exists public.content_reports (
  id uuid primary key default gen_random_uuid(),
  church_id uuid not null references public.churches(id) on delete cascade,
  reporter_member_id uuid references public.members(id) on delete set null,
  about_member_id uuid references public.members(id) on delete set null, -- filled in by the database
  kind text not null check (kind in ('chat', 'win', 'reply')),
  item uuid not null,
  excerpt text not null default '', -- filled in by the database: what was reported
  about_name text not null default '',
  team_name text not null default '',
  reason text not null check (length(reason) between 1 and 200),
  status text not null default 'open' check (status in ('open', 'removed', 'kept')),
  created_at timestamptz not null default now()
);
create index if not exists content_reports_church on public.content_reports (church_id, created_at desc);
alter table public.content_reports enable row level security;
drop policy if exists "report content" on public.content_reports;
create policy "report content" on public.content_reports for insert
  with check (reporter_member_id = public.my_member_id(church_id) and status = 'open');
drop policy if exists "staff and owners read reports" on public.content_reports;
create policy "staff and owners read reports" on public.content_reports for select using (
  public.is_owner()
  or (public.is_staff(church_id) and about_member_id is distinct from public.my_member_id(church_id))
);

-- The report's words come from the real message, and only if the reporter can see it.
create or replace function public.fill_report()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  c uuid;
begin
  new.about_member_id := null;
  if new.kind = 'chat' then
    select church_id, by_member_id, body into c, new.about_member_id, new.excerpt
      from public.chat_messages where id = new.item and public.can_see_chat(chat_id);
  elsif new.kind = 'win' then
    select church_id, by_member_id, body into c, new.about_member_id, new.excerpt
      from public.wins where id = new.item and public.is_member(church_id);
  else
    select r.church_id, r.by_member_id, r.body into c, new.about_member_id, new.excerpt
      from public.problem_replies r join public.problems p on p.id = r.problem_id
      where r.id = new.item and (public.is_oversight(p.church_id) or p.from_member_id = public.my_member_id(p.church_id));
  end if;
  if c is null or c <> new.church_id then
    raise exception 'That post isn''t here anymore' using errcode = 'check_violation';
  end if;
  select coalesce((select name from public.members where id = new.about_member_id), ''),
         (select name from public.churches where id = c)
    into new.about_name, new.team_name;
  return new;
end $$;
drop trigger if exists fill_report on public.content_reports;
create trigger fill_report before insert on public.content_reports
  for each row execute function public.fill_report();

-- Staff (their team) or Kinector (any team) act on a report: take the post down, or keep it.
create or replace function public.resolve_report(report uuid, remove boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  r public.content_reports;
begin
  select * into r from public.content_reports where id = report;
  if r.id is null or not (public.is_owner()
     or (public.is_staff(r.church_id) and r.about_member_id is distinct from public.my_member_id(r.church_id))) then
    raise exception 'Only staff can do that' using errcode = 'insufficient_privilege';
  end if;
  if remove then
    if r.kind = 'chat' then delete from public.chat_messages where id = r.item;
    elsif r.kind = 'win' then delete from public.wins where id = r.item;
    else delete from public.problem_replies where id = r.item; end if;
  end if;
  update public.content_reports set status = case when remove then 'removed' else 'kept' end
   where kind = r.kind and item = r.item and status = 'open';
end $$;
revoke all on function public.resolve_report(uuid, boolean) from public, anon;
grant execute on function public.resolve_report(uuid, boolean) to authenticated;

-- Who hears about a new report: that team's staff (not the person reported) and Kinector's owners.
create or replace function public.report_push_targets(item uuid, caller uuid)
returns table (member_id uuid, title text, body text, url text)
language plpgsql stable security definer set search_path = public as $$
declare
  r public.content_reports;
begin
  select * into r from public.content_reports where id = report_push_targets.item;
  if not exists (select 1 from public.members m where m.id = r.reporter_member_id and m.user_id = caller) then return; end if;
  return query
    select m.id, 'A post was reported'::text, r.reason || case when r.team_name <> '' then ' · ' || r.team_name else '' end,
           case when m.church_id = r.church_id and m.role in ('admin', 'staff') then '#/reports' else '#/owner/reports' end
    from public.members m
    where m.active and m.id is distinct from r.about_member_id and m.id is distinct from r.reporter_member_id
      and ((m.church_id = r.church_id and m.role in ('admin', 'staff')) or m.id in (select public.owner_member_ids()));
end $$;
revoke all on function public.report_push_targets(uuid, uuid) from public, anon, authenticated;
grant execute on function public.report_push_targets(uuid, uuid) to service_role;

-- ---------------------------------------------------------------------------
-- 1c. The worst language can't be posted in chats or wins. (Problems and their replies are
--     left alone: a leader may need to repeat exactly what was said.)
-- ---------------------------------------------------------------------------
create table if not exists public.blocked_words (word text primary key); -- a whole word; % at the end also matches endings
alter table public.blocked_words enable row level security; -- no policies: only the server reads it
revoke all on public.blocked_words from authenticated, anon;
insert into public.blocked_words values
  ('fuck%'), ('motherfuck%'), ('shit'), ('bullshit'), ('cunt%'), ('whore%'), ('slut%'), ('bitch%'),
  ('nigger%'), ('nigga%'), ('faggot%'), ('fag'), ('fags'), ('retard'), ('retards'), ('kike%'), ('spic'), ('spics'), ('chink'), ('chinks'),
  ('wetback%'), ('tranny'), ('trannies'), ('kys'), ('porn%'), ('blowjob%'), ('dildo%')
on conflict do nothing;

create or replace function public.has_blocked_words(t text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from regexp_split_to_table(lower(coalesce(t, '')), '[^a-z0-9]+') w
    join public.blocked_words b on w like b.word
  )
$$;
create or replace function public.check_language()
returns trigger language plpgsql as $$
begin
  if public.has_blocked_words(new.body) then
    raise exception 'Please take out the offensive language and try again.' using errcode = 'check_violation';
  end if;
  return new;
end $$;
drop trigger if exists check_language on public.chat_messages;
create trigger check_language before insert on public.chat_messages for each row execute function public.check_language();
drop trigger if exists check_language on public.wins;
create trigger check_language before insert on public.wins for each row execute function public.check_language();

-- ---------------------------------------------------------------------------
-- 2. Deleting your own account
-- ---------------------------------------------------------------------------
-- People who left keep a nameless row, so the team's records (attendance, problems) still add up.
alter table public.members drop constraint if exists members_phone_or_email;
alter table public.members add constraint members_phone_or_email check (phone is not null or email is not null or not active);

-- Teams that would be left with nobody in charge if the signed-in person deleted their account.
create or replace function public.teams_only_i_run()
returns table (id uuid, name text, people int, paid boolean)
language sql stable security definer set search_path = public as $$
  select c.id, c.name, (select count(*)::int from public.members x where x.church_id = c.id and x.active), c.stripe_subscription is not null
  from public.members m join public.churches c on c.id = m.church_id
  where m.user_id = auth.uid() and m.active and m.role = 'admin'
    and not exists (select 1 from public.members o where o.church_id = c.id and o.active and o.role = 'admin' and o.id <> m.id)
$$;
revoke all on function public.teams_only_i_run() from public, anon;
grant execute on function public.teams_only_i_run() to authenticated;

create or replace function public.delete_my_account(delete_my_teams boolean default false)
returns void language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  doomed uuid[];
  mine uuid[];
begin
  if uid is null then raise exception 'Not signed in'; end if;
  select coalesce(array_agg(t.id), '{}') into doomed from public.teams_only_i_run() t;
  if cardinality(doomed) > 0 and not delete_my_teams then
    raise exception 'You are the only admin of a team. Make someone else an admin first, or delete the team too.';
  end if;
  if exists (select 1 from public.teams_only_i_run() t where t.paid) then
    raise exception 'This team''s paid plan has to be canceled before it can be deleted. Try again in a minute.';
  end if;
  select coalesce(array_agg(m.id), '{}') into mine from public.members m where m.user_id = uid;

  -- From here on this runs as the server, not as the person (the profile guard allows that).
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);

  delete from public.churches where id = any (doomed);

  -- What they wrote and what was written about them goes.
  delete from public.chat_messages where by_member_id = any (mine);
  delete from public.chats c where c.kind = 'direct' and string_to_array(c.pair, ':') && (select coalesce(array_agg(x::text), '{}') from unnest(mine) x);
  delete from public.wins where by_member_id = any (mine);
  delete from public.win_cheers where member_id = any (mine);
  delete from public.checkins where member_id = any (mine);
  delete from public.event_rsvps where member_id = any (mine);
  delete from public.chat_reads where member_id = any (mine);
  delete from public.push_subscriptions where member_id = any (mine);
  delete from public.help_requests where member_id = any (mine);
  delete from public.pack_questions where member_id = any (mine);
  delete from public.pack_progress where member_id = any (mine);
  delete from public.member_blocks where member_id = any (mine) or blocked_member_id = any (mine);
  update public.content_reports set about_name = '' where about_member_id = any (mine);

  -- Problems, replies and attendance stay with the team, without their name.
  update public.members
     set user_id = null, active = false, name = 'Former member', phone = null, email = null, title = '', photo = null,
         availability = '', serving_since = null, group_id = null, role = 'leader', can_see_contacts = false
   where id = any (mine);

  delete from auth.users where id = uid;
end $$;
revoke all on function public.delete_my_account(boolean) from public, anon;
grant execute on function public.delete_my_account(boolean) to authenticated;

-- Photos can be taken down: your own profile and win photos, or any of your team's if you're staff.
create or replace function public.can_delete_photo(path text)
returns boolean language sql stable security definer set search_path = public as $$
  select path ~ '^[0-9a-f-]{36}/(wins|problems|people)/[0-9a-f-]{36}\.jpg$' and (
    public.is_staff(split_part(path, '/', 1)::uuid)
    or exists (select 1 from public.members m where m.user_id = auth.uid() and m.photo = path)
    or exists (select 1 from public.wins w join public.members m on m.id = w.by_member_id
               where m.user_id = auth.uid() and path = any (w.photos))
  )
$$;
drop policy if exists "photos delete" on storage.objects;
create policy "photos delete" on storage.objects for delete using (bucket_id = 'photos' and public.can_delete_photo(name));

-- ---------------------------------------------------------------------------
-- 3. iPhone app notifications: the phone's Apple token is saved as apns:<token>
-- ---------------------------------------------------------------------------
alter table public.push_subscriptions drop constraint if exists push_subscriptions_endpoint_check;
alter table public.push_subscriptions add constraint push_subscriptions_endpoint_check
  check (endpoint ~ '^(https://|apns:[0-9a-fA-F]{32,200}$)');

-- A phone belongs to whoever signed in on it last.
create or replace function public.save_phone(token text)
returns void language plpgsql security definer set search_path = public as $$
declare
  m public.members;
begin
  select * into m from public.members where user_id = auth.uid() and active order by created_at limit 1;
  if m.id is null then raise exception 'Not signed in'; end if;
  delete from public.push_subscriptions where endpoint = 'apns:' || token;
  insert into public.push_subscriptions (endpoint, member_id, church_id, p256dh, auth) values ('apns:' || token, m.id, m.church_id, '', '');
end $$;
revoke all on function public.save_phone(text) from public, anon;
grant execute on function public.save_phone(text) to authenticated;

grant select, insert, update, delete on public.member_blocks, public.content_reports to authenticated;
grant all on public.member_blocks, public.content_reports, public.blocked_words to service_role;
