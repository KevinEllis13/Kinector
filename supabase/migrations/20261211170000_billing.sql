-- Billing with Stripe. The billing Edge Function starts checkout and, when Stripe says a
-- payment went through (or a subscription ended), sets the team's plan. Nobody in the app
-- can change these columns; only the server's service key can.
alter table public.churches add column if not exists stripe_customer text;
alter table public.churches add column if not exists stripe_subscription text;
alter table public.churches add column if not exists billing_status text not null default 'none'; -- none, active, past_due, canceled
alter table public.churches add column if not exists billing_period text; -- month or year
alter table public.churches add column if not exists paid_until timestamptz;

create or replace function public.guard_church_billing()
returns trigger language plpgsql as $$
begin
  if (new.stripe_customer is distinct from old.stripe_customer
      or new.stripe_subscription is distinct from old.stripe_subscription
      or new.billing_status is distinct from old.billing_status
      or new.billing_period is distinct from old.billing_period
      or new.paid_until is distinct from old.paid_until)
     and current_user in ('authenticated', 'anon') then
    raise exception 'Billing is changed through Stripe';
  end if;
  return new;
end $$;
drop trigger if exists guard_church_billing on public.churches;
create trigger guard_church_billing before update on public.churches
  for each row execute function public.guard_church_billing();
