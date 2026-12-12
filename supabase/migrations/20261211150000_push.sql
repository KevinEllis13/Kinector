-- Phone notifications (web push). Each phone that turns notifications on saves a
-- subscription here. The push Edge Function sends the notifications.
create table public.push_subscriptions (
  endpoint text primary key check (endpoint ~ '^https://'),
  member_id uuid not null references public.members(id) on delete cascade,
  church_id uuid not null references public.churches(id) on delete cascade,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
create index on public.push_subscriptions (member_id);
alter table public.push_subscriptions enable row level security;
create policy "own push subscriptions" on public.push_subscriptions for all
  using (member_id = public.my_member_id(church_id))
  with check (member_id = public.my_member_id(church_id));

-- The server's signing keys for web push. Made once by the push function; nobody in the app can read the private key.
create table public.push_keys (
  id int primary key default 1 check (id = 1),
  public_key text not null,
  private_jwk jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.push_keys enable row level security; -- no policies: only the server's service key gets in
revoke all on public.push_keys from authenticated, anon;

-- Who gets a notification when someone adds something, and what it says.
-- Only for the person who added it (caller = their sign-in id), and only to people allowed to see it.
create or replace function public.push_targets(kind text, item uuid, caller uuid)
returns table (member_id uuid, title text, body text, url text)
language plpgsql stable security definer set search_path = public as $$
declare
  author public.members;
begin
  if kind = 'problem' then
    select m.* into author from public.problems p join public.members m on m.id = p.from_member_id where p.id = item;
    if author.user_id is distinct from caller then return; end if;
    return query
      select m.id, case when p.urgency = 'Urgent' then 'Urgent problem' else 'New problem' end,
             author.name || ': ' || p.title, '#/problems/' || p.id
      from public.problems p join public.members m on m.church_id = p.church_id
      where p.id = item and m.active and m.role in ('admin', 'staff', 'coordinator') and m.id <> author.id;

  elsif kind = 'reply' then
    select m.* into author from public.problem_replies r join public.members m on m.id = r.by_member_id where r.id = item;
    if author.user_id is distinct from caller then return; end if;
    return query
      select distinct m.id, 'Reply: ' || p.title, author.name || ': ' || left(r.body, 140), '#/problems/' || p.id
      from public.problem_replies r join public.problems p on p.id = r.problem_id
      join public.members m on m.church_id = p.church_id and m.active
      where r.id = item and m.id <> author.id and (
        m.id in (p.from_member_id, p.owner_member_id)
        or (p.owner_member_id is null and m.role in ('admin', 'staff', 'coordinator'))
        or m.id in (select x.by_member_id from public.problem_replies x where x.problem_id = p.id)
      ) and (m.role in ('admin', 'staff', 'coordinator') or m.id = p.from_member_id);

  elsif kind = 'chat' then
    select m.* into author from public.chat_messages cm join public.members m on m.id = cm.by_member_id where cm.id = item;
    if author.user_id is distinct from caller then return; end if;
    return query
      select m.id, case when c.kind = 'direct' then author.name else c.name end,
             case when c.kind = 'direct' then left(cm.body, 140) else author.name || ': ' || left(cm.body, 140) end,
             '#/chats/' || c.id
      from public.chat_messages cm join public.chats c on c.id = cm.chat_id
      join public.members m on m.church_id = c.church_id and m.active
      where cm.id = item and m.id <> author.id and (
        c.kind in ('all', 'announcements')
        or (c.kind = 'coordinators' and m.role in ('admin', 'staff', 'coordinator'))
        or (c.kind = 'group' and (m.role in ('admin', 'staff') or m.group_id = c.group_id))
        or (c.kind = 'direct' and m.id::text = any (string_to_array(c.pair, ':')))
      );

  elsif kind = 'task' then
    select m.* into author from public.tasks t join public.members m on m.id = t.created_by where t.id = item;
    if author.user_id is distinct from caller then return; end if;
    return query
      select t.assignee_member_id, 'New task from ' || author.name, t.title, '#/tasks'
      from public.tasks t where t.id = item and t.assignee_member_id is not null and t.assignee_member_id <> author.id;

  elsif kind = 'pack' then
    select m.* into author from public.packs k join public.members m on m.id = k.created_by where k.id = item;
    if author.user_id is distinct from caller then return; end if;
    return query
      select m.id, 'This week''s pack is ready', k.title || case when k.video_url <> '' then ' · watch the video' else '' end, '#/packs/' || k.id
      from public.packs k join public.members m on m.church_id = k.church_id and m.active
      where k.id = item and k.send_at <= now() + interval '5 minutes' and m.role = 'leader'
        and (cardinality(k.audience) = 0 or m.group_id = any (k.audience));
  end if;
end $$;
revoke all on function public.push_targets(text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.push_targets(text, uuid, uuid) to service_role;
