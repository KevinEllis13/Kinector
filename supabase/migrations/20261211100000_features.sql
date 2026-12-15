-- Settings: each team's main admin turns extra features on or off, so a small team
-- can keep the app simple. Missing keys mean "on".
alter table public.churches add column features jsonb not null default '{}'::jsonb
  check (jsonb_typeof(features) = 'object');

-- Only the main admin may change the feature switches (staff can still edit other church fields).
create or replace function public.guard_church_features()
returns trigger language plpgsql as $$
begin
  if new.features is distinct from old.features and coalesce(public.my_role(new.id) <> 'admin', true) then
    raise exception 'Only the main admin changes settings';
  end if;
  return new;
end $$;
create trigger guard_church_features before update on public.churches
  for each row execute function public.guard_church_features();
