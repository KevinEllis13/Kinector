-- Home screen: the main things to focus on this week, and questions leaders send
-- to staff after this week's training video.

create table public.focus_items (
  id uuid primary key default gen_random_uuid(),
  church_id uuid not null references public.churches(id) on delete cascade,
  week_of date not null, -- the Monday of that week
  body text not null check (length(body) between 1 and 200),
  sort int not null default 0,
  created_by uuid references public.members(id) on delete set null,
  created_at timestamptz not null default now()
);
create index focus_items_week on public.focus_items (church_id, week_of);
alter table public.focus_items enable row level security;
create policy "read focus" on public.focus_items for select using (public.is_member(church_id));
create policy "staff set focus" on public.focus_items for all using (public.is_staff(church_id)) with check (public.is_staff(church_id));

create table public.pack_questions (
  id uuid primary key default gen_random_uuid(),
  church_id uuid not null references public.churches(id) on delete cascade,
  pack_id uuid not null references public.packs(id) on delete cascade,
  member_id uuid references public.members(id) on delete set null,
  body text not null check (length(body) between 1 and 2000),
  answered boolean not null default false,
  created_at timestamptz not null default now()
);
create index pack_questions_open on public.pack_questions (church_id, answered, created_at desc);
alter table public.pack_questions enable row level security;

-- Staff read every question; a leader reads only their own.
create policy "read questions" on public.pack_questions for select
  using (public.is_staff(church_id) or member_id = public.my_member_id(church_id));
-- Anyone who can see the pack can ask about it, as themselves.
create policy "ask about a pack" on public.pack_questions for insert with check (
  member_id = public.my_member_id(church_id)
  and exists (select 1 from public.packs p where p.id = pack_id and p.church_id = pack_questions.church_id)
);
create policy "staff answer questions" on public.pack_questions for update
  using (public.is_staff(church_id)) with check (public.is_staff(church_id));

-- Staff may only flip "answered"; the question itself can't be rewritten.
create or replace function public.guard_question_update()
returns trigger language plpgsql as $$
begin
  if new.body <> old.body or new.member_id is distinct from old.member_id or new.pack_id <> old.pack_id
     or new.church_id <> old.church_id or new.created_at <> old.created_at then
    raise exception 'Only "answered" can change';
  end if;
  return new;
end $$;
create trigger guard_question_update before update on public.pack_questions
  for each row execute function public.guard_question_update();
