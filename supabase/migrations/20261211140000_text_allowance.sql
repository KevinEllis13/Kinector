-- Monthly text allowance: each plan includes a number of texts a month, so heavy
-- texting can't cost more than the plan brings in. Past it, texting pauses until the
-- 1st (no surprise bills). A text to 100 people that takes 2 texts each uses 200.
-- Keep these numbers in step with TEXTS in src/lib/plans.ts.
alter table public.churches add column texts_per_month int check (texts_per_month >= 0); -- a custom deal; empty = the plan's number
alter table public.sms_messages add column texts int not null default 0 check (texts >= 0); -- recipients x texts each

create or replace function public.guard_church_plan()
returns trigger language plpgsql as $$
begin
  if (new.plan is distinct from old.plan or new.founding is distinct from old.founding
      or new.texts_per_month is distinct from old.texts_per_month)
     and current_user in ('authenticated', 'anon') then
    raise exception 'Plans are changed through billing';
  end if;
  return new;
end $$;

-- Staff can't set how many texts a message uses; only the texting service can.
create or replace function public.guard_message_texts()
returns trigger language plpgsql as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then new.texts := 0;
    elsif new.texts is distinct from old.texts then new.texts := old.texts;
    end if;
  end if;
  return new;
end $$;
create trigger guard_message_texts before insert or update on public.sms_messages
  for each row execute function public.guard_message_texts();

create or replace function public.text_allowance(c uuid)
returns int language sql stable security definer set search_path = public as $$
  select coalesce(texts_per_month, case plan
    when 'free' then 0 when 'starter' then 0 when 'growth' then 1500 when 'unlimited' then 4000 else 0 end)
  from public.churches where id = c
$$;

-- Texts used this calendar month (in the team's time zone), counting ones scheduled to go out.
create or replace function public.texts_used(c uuid, skip uuid default null)
returns int language sql stable security definer set search_path = public as $$
  select coalesce(sum(m.texts), 0)::int
  from public.sms_messages m join public.churches ch on ch.id = m.church_id
  where m.church_id = c and m.status in ('scheduled', 'sending', 'sent')
    and (skip is null or m.id <> skip)
    and date_trunc('month', m.send_at at time zone coalesce(ch.timezone, 'America/Chicago'))
      = date_trunc('month', now() at time zone coalesce(ch.timezone, 'America/Chicago'))
$$;

-- For the Plan and Texts screens.
create or replace function public.text_usage(c uuid)
returns table (used int, allowance int) language sql stable security definer set search_path = public as $$
  select public.texts_used(c), public.text_allowance(c) where public.is_member(c)
$$;
revoke all on function public.text_usage(uuid) from public, anon;
grant execute on function public.text_usage(uuid) to authenticated;
revoke all on function public.texts_used(uuid, uuid) from public, anon, authenticated;
revoke all on function public.text_allowance(uuid) from public, anon, authenticated;
grant execute on function public.texts_used(uuid, uuid) to service_role;
grant execute on function public.text_allowance(uuid) to service_role;
