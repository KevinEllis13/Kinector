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
