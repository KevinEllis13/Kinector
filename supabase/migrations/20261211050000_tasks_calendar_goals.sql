-- Tasks, calendar and goals screens. The tables came with the foundation; this tightens
-- who sees which tasks so boys' and girls' groups stay apart, and adds event notes.

-- Tasks: staff see all. Coordinators see tasks they made, tasks for themselves, and tasks
-- for leaders in their own group. Leaders see only tasks assigned to them.
create or replace function public.can_see_task(t public.tasks)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_staff(t.church_id)
    or t.assignee_member_id = public.my_member_id(t.church_id)
    or (public.my_role(t.church_id) = 'coordinator' and (
      t.created_by = public.my_member_id(t.church_id)
      or exists (
        select 1 from public.members a join public.members me on me.id = public.my_member_id(t.church_id)
        where a.id = t.assignee_member_id and a.group_id is not null and a.group_id = me.group_id
      )
    ))
$$;

drop policy "read tasks" on public.tasks;
drop policy "update tasks" on public.tasks;
drop policy "delete tasks" on public.tasks;
create policy "read tasks" on public.tasks for select using (public.can_see_task(tasks));
create policy "update tasks" on public.tasks for update using (public.can_see_task(tasks));
create policy "delete tasks" on public.tasks for delete using (public.is_oversight(church_id) and public.can_see_task(tasks));

-- Leaders may only check their task off, not rename or reassign it.
create or replace function public.guard_task_update()
returns trigger language plpgsql as $$
begin
  if auth.uid() is not null and not public.is_oversight(old.church_id) and (
    new.title is distinct from old.title or new.assignee_member_id is distinct from old.assignee_member_id
    or new.due_date is distinct from old.due_date or new.church_id is distinct from old.church_id) then
    raise exception 'Leaders can only check tasks off' using errcode = 'insufficient_privilege';
  end if;
  return new;
end $$;
create trigger guard_task_update before update on public.tasks for each row execute function public.guard_task_update();

alter table public.events add column notes text not null default '';
alter table public.goals add column sort int not null default 0;
