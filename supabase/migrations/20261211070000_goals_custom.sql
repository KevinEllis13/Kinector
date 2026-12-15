-- Custom goals: each team's admin sets its own goals (by hand or with the AI helper),
-- and the team logs progress as it happens ("2 baptisms Sunday").

alter table public.goals
  add column category text not null default '',
  add column why text not null default '',
  add column due date;

-- Only the team's main admin creates, edits or removes goals.
drop policy "manage goals" on public.goals;
create policy "admin manages goals" on public.goals for all
  using (public.my_role(church_id) = 'admin') with check (public.my_role(church_id) = 'admin');

-- Progress log. Staff and coordinators add entries; the goal's number follows.
create table public.goal_updates (
  id uuid primary key default gen_random_uuid(),
  church_id uuid not null references public.churches(id) on delete cascade,
  goal_id uuid not null references public.goals(id) on delete cascade,
  amount numeric not null check (amount <> 0 and abs(amount) <= 100000),
  note text not null default '' check (length(note) <= 500),
  member_id uuid references public.members(id) on delete set null,
  created_at timestamptz not null default now()
);
create index goal_updates_goal on public.goal_updates (goal_id, created_at desc);
alter table public.goal_updates enable row level security;

create policy "read goal updates" on public.goal_updates for select using (public.is_member(church_id));
create policy "log goal progress" on public.goal_updates for insert with check (public.is_oversight(church_id));

create or replace function public.apply_goal_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.goals where id = new.goal_id and church_id = new.church_id) then
    raise exception 'Goal not found';
  end if;
  new.member_id := public.my_member_id(new.church_id);
  new.created_at := now();
  update public.goals set current = greatest(0, current + new.amount) where id = new.goal_id;
  return new;
end $$;

create trigger apply_goal_update before insert on public.goal_updates
  for each row execute function public.apply_goal_update();
