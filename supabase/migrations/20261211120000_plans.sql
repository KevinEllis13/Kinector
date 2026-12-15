-- Plans: which price tier each team is on. Nobody can change it from the app;
-- it is set by us (and later by Stripe billing) with the service key or the SQL Editor.
alter table public.churches add column plan text not null default 'free'
  check (plan in ('free', 'starter', 'growth', 'unlimited'));
alter table public.churches add column founding boolean not null default false;

create or replace function public.guard_church_plan()
returns trigger language plpgsql as $$
begin
  if (new.plan is distinct from old.plan or new.founding is distinct from old.founding)
     and current_user in ('authenticated', 'anon') then
    raise exception 'Plans are changed through billing';
  end if;
  return new;
end $$;
create trigger guard_church_plan before update on public.churches
  for each row execute function public.guard_church_plan();
