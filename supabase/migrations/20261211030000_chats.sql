-- Team chats inside the app (replaces GroupMe for the team).
--   all            everyone in the ministry
--   announcements  everyone reads; only staff post
--   group          one per group (HS Boys, HS Girls...): that group's leaders and coordinators, plus staff
--   coordinators   coordinators and staff
--   direct         two people
-- Boys' and girls' groups never see each other's group chat.

create table public.chats (
  id uuid primary key default gen_random_uuid(),
  church_id uuid not null references public.churches(id) on delete cascade,
  kind text not null check (kind in ('all', 'announcements', 'group', 'coordinators', 'direct')),
  name text not null default '',
  group_id uuid references public.groups(id) on delete cascade,
  pair text, -- direct chats: the two member ids, sorted, joined with ':'
  created_at timestamptz not null default now(),
  check ((kind = 'group') = (group_id is not null)),
  check ((kind = 'direct') = (pair is not null))
);
create unique index chats_one_each on public.chats (church_id, kind) where kind in ('all', 'announcements', 'coordinators');
create unique index chats_one_per_group on public.chats (group_id) where kind = 'group';
create unique index chats_one_per_pair on public.chats (church_id, pair) where kind = 'direct';

create table public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  chat_id uuid not null references public.chats(id) on delete cascade,
  church_id uuid not null references public.churches(id) on delete cascade,
  by_member_id uuid references public.members(id) on delete set null,
  body text not null check (length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index on public.chat_messages (chat_id, created_at desc);

create table public.chat_reads (
  chat_id uuid not null references public.chats(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  church_id uuid not null references public.churches(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (chat_id, member_id)
);

-- Can the signed-in person read this chat?
create or replace function public.can_see_chat(chat uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.chats c
    join public.members me on me.church_id = c.church_id and me.user_id = auth.uid() and me.active
    where c.id = chat and (
      c.kind in ('all', 'announcements')
      or (c.kind = 'coordinators' and me.role in ('admin', 'staff', 'coordinator'))
      or (c.kind = 'group' and (me.role in ('admin', 'staff') or me.group_id = c.group_id))
      or (c.kind = 'direct' and me.id::text = any (string_to_array(c.pair, ':')))
    )
  )
$$;

create or replace function public.can_post_chat(chat uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.can_see_chat(chat) and (
    (select kind from public.chats where id = chat) <> 'announcements'
    or public.is_staff((select church_id from public.chats where id = chat))
  )
$$;

alter table public.chats enable row level security;
alter table public.chat_messages enable row level security;
alter table public.chat_reads enable row level security;

create policy "read chats" on public.chats for select using (public.can_see_chat(id));
create policy "read messages" on public.chat_messages for select using (public.can_see_chat(chat_id));
create policy "post messages" on public.chat_messages for insert with check (
  public.can_post_chat(chat_id) and by_member_id = public.my_member_id(church_id)
  and church_id = (select church_id from public.chats where id = chat_id)
);
create policy "delete own messages" on public.chat_messages for delete using (
  by_member_id = public.my_member_id(church_id) or public.is_staff(church_id)
);
create policy "own reads" on public.chat_reads for all
  using (member_id = public.my_member_id(church_id)) with check (member_id = public.my_member_id(church_id) and public.can_see_chat(chat_id));

-- Make sure the standard chats exist (called when someone opens Chats; safe to repeat).
create or replace function public.ensure_chats(c uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_member(c) then raise exception 'Not a member' using errcode = 'insufficient_privilege'; end if;
  insert into public.chats (church_id, kind, name)
  select c, k, n from (values ('all', 'Everyone'), ('announcements', 'Announcements'), ('coordinators', 'Coordinators')) v(k, n)
  on conflict do nothing;
  insert into public.chats (church_id, kind, name, group_id)
  select c, 'group', g.name, g.id from public.groups g where g.church_id = c
  on conflict do nothing;
end $$;

-- Start (or reopen) a direct chat with another team member.
create or replace function public.open_direct_chat(other uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  c uuid; me uuid; p text; chat uuid;
begin
  select church_id into c from public.members where id = other and active;
  me := public.my_member_id(c);
  if c is null or me is null or me = other then raise exception 'You can only message people on your team' using errcode = 'insufficient_privilege'; end if;
  p := least(me::text, other::text) || ':' || greatest(me::text, other::text);
  insert into public.chats (church_id, kind, pair) values (c, 'direct', p) on conflict do nothing;
  select id into chat from public.chats where church_id = c and kind = 'direct' and pair = p;
  return chat;
end $$;

revoke all on function public.ensure_chats(uuid) from public, anon;
grant execute on function public.ensure_chats(uuid) to authenticated;
revoke all on function public.open_direct_chat(uuid) from public, anon;
grant execute on function public.open_direct_chat(uuid) to authenticated;

-- Live updates: new messages appear without refreshing (privacy rules still apply).
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.chat_messages;
  end if;
end $$;
