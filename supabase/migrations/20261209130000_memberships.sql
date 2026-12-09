-- Memberships schema (odd/tasks/e18-membership.md T1, S1, S2, S5). Staff create membership plans,
-- pick the programs each plan includes and set a price per period (monthly, bimonthly, annual) and
-- payment type (prepaid card, bank transfer, auto-renewing card subscription). A membership is one
-- paid stretch of a plan (a subscription keeps one row and moves its end at each paid invoice).
-- Membership payments get their own table, as technique reviews do, because `payments` is tied to
-- a program offer. A member's started program is an ordinary enrollment linked to her membership,
-- so every existing access rule (RLS, drip, today, progress, alerts) keeps working.
-- The server writes memberships and their payments (service role or security definer functions in
-- T2); students read active plans and prices and only their own memberships and payments.

alter type public.enrollment_source add value 'membership';

create type public.membership_period as enum ('monthly', 'bimonthly', 'annual');
create type public.membership_payment_type as enum ('card', 'transfer', 'card_recurring');

-- Months of access one period buys.
create function public.membership_period_months(period public.membership_period)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case period when 'monthly' then 1 when 'bimonthly' then 2 when 'annual' then 12 end;
$$;

-- S1: plans.
create table public.membership_plans (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) between 1 and 120),
  description text check (char_length(description) <= 2000),
  is_active boolean not null default false,
  position smallint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.membership_plans is 'A membership plan: the programs it includes and its prices; on sale when active.';

create trigger set_updated_at before update on public.membership_plans
  for each row execute function public.set_updated_at();

create table public.membership_plan_programs (
  plan_id uuid not null references public.membership_plans (id) on delete cascade,
  program_id uuid not null references public.programs (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (plan_id, program_id)
);

create index on public.membership_plan_programs (program_id);

-- S2: one price per plan, period and payment type. Stripe's minimum charge in MXN is 10.00.
create table public.membership_prices (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.membership_plans (id) on delete cascade,
  period public.membership_period not null,
  payment_type public.membership_payment_type not null,
  price_mxn numeric(10, 2) not null check (price_mxn >= 10 and price_mxn <= 99999.99),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (plan_id, period, payment_type)
);

create trigger set_updated_at before update on public.membership_prices
  for each row execute function public.set_updated_at();

-- Memberships: valid while status is active and access_today() is within starts_on..ends_on.
create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  plan_id uuid not null references public.membership_plans (id) on delete restrict,
  period public.membership_period not null,
  payment_type public.membership_payment_type not null,
  status text not null default 'active' check (status in ('active', 'refunded')),
  starts_on date not null,
  ends_on date not null,
  -- Subscriptions only: Stripe renews it while on; off = access until ends_on, then it ends.
  auto_renew boolean not null default false,
  stripe_subscription_id text unique,
  stripe_customer_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint memberships_dates check (ends_on >= starts_on),
  constraint memberships_subscription check ((payment_type = 'card_recurring') = (stripe_subscription_id is not null)),
  constraint memberships_auto_renew check (not auto_renew or payment_type = 'card_recurring')
);

comment on table public.memberships is 'A paid stretch of a membership plan; a subscription keeps one row and moves ends_on at each paid invoice.';

create index memberships_user_idx on public.memberships (user_id, ends_on desc);

create trigger set_updated_at before update on public.memberships
  for each row execute function public.set_updated_at();

-- Membership payments: Stripe Checkout session, Stripe invoice, or transfer reference.
create table public.membership_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete set null,
  plan_id uuid not null references public.membership_plans (id) on delete restrict,
  period public.membership_period not null,
  payment_type public.membership_payment_type not null,
  provider text not null check (provider in ('stripe', 'transfer')),
  -- Unique, so a replayed webhook or a repeated request records nothing new.
  provider_ref text not null unique,
  amount_mxn numeric(10, 2) not null check (amount_mxn >= 0),
  status public.payment_status not null default 'pending',
  membership_id uuid references public.memberships (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on column public.membership_payments.provider_ref is
  'Stripe Checkout session id (prepaid card), Stripe invoice id (subscription), or the transfer reference (MS-XXXXXXXX).';

create index membership_payments_user_idx on public.membership_payments (user_id, created_at desc);
create index membership_payments_status_idx on public.membership_payments (status, created_at desc);

create trigger set_updated_at before update on public.membership_payments
  for each row execute function public.set_updated_at();

-- S5: the membership a started program belongs to (null for purchases and manual grants).
alter table public.enrollments
  add column membership_id uuid references public.memberships (id) on delete restrict;

create index enrollments_membership_idx on public.enrollments (membership_id) where membership_id is not null;

-- Plans on sale, readable by the programs and prices policies.
create function public.membership_plan_is_active(plan uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select p.is_active from public.membership_plans p where p.id = plan), false);
$$;

revoke execute on function public.membership_plan_is_active(uuid) from public, anon;
grant execute on function public.membership_plan_is_active(uuid) to authenticated, service_role;

alter table public.membership_plans enable row level security;
revoke all on public.membership_plans from anon, authenticated;
grant select, insert, update, delete on public.membership_plans to authenticated;
create policy "membership_plans: staff manage" on public.membership_plans
  for all to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));
create policy "membership_plans: signed-in users read plans on sale" on public.membership_plans
  for select to authenticated using (is_active);

alter table public.membership_plan_programs enable row level security;
revoke all on public.membership_plan_programs from anon, authenticated;
grant select, insert, update, delete on public.membership_plan_programs to authenticated;
create policy "membership_plan_programs: staff manage" on public.membership_plan_programs
  for all to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));
create policy "membership_plan_programs: signed-in users read plans on sale" on public.membership_plan_programs
  for select to authenticated using (public.membership_plan_is_active(plan_id));

alter table public.membership_prices enable row level security;
revoke all on public.membership_prices from anon, authenticated;
grant select, insert, update, delete on public.membership_prices to authenticated;
create policy "membership_prices: staff manage" on public.membership_prices
  for all to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));
create policy "membership_prices: signed-in users read active prices of plans on sale" on public.membership_prices
  for select to authenticated using (is_active and public.membership_plan_is_active(plan_id));

alter table public.memberships enable row level security;
revoke all on public.memberships from anon, authenticated;
grant select on public.memberships to authenticated;
create policy "memberships: owner or staff read" on public.memberships
  for select to authenticated using (user_id = (select auth.uid()) or (select public.is_staff()));

alter table public.membership_payments enable row level security;
revoke all on public.membership_payments from anon, authenticated;
grant select on public.membership_payments to authenticated;
create policy "membership_payments: owner or staff read" on public.membership_payments
  for select to authenticated using (user_id = (select auth.uid()) or (select public.is_staff()));
