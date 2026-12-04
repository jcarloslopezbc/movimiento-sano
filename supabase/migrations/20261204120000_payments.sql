-- Payments (odd/tasks/e3-payments.md S3, S4, S7). A Stripe Checkout session becomes one payment
-- row, keyed by its session id so every webhook event about it is idempotent. A paid checkout
-- grants the student's next block range (purchases go in order, E2 S4) as an active enrollment;
-- an unpaid OXXO voucher stays a pending payment with no enrollment until it is paid. Only the
-- service role (the app's webhook) records checkouts.

create type public.payment_status as enum ('pending', 'paid', 'failed', 'unfulfilled');

comment on type public.payment_status is
  'unfulfilled = paid while nothing was left to buy; staff refund it.';

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete set null,
  program_id uuid not null references public.programs (id) on delete restrict,
  offer_id uuid references public.program_offers (id) on delete set null,
  -- A copy of the offer when the checkout was recorded, so later edits of the offer do not change
  -- what was bought. offer_periods null = the whole program.
  offer_periods smallint check (offer_periods >= 1),
  access_months smallint not null check (access_months between 1 and 60),
  provider text not null default 'stripe' check (provider = 'stripe'),
  provider_session_id text not null unique,
  amount_mxn numeric(10, 2) not null check (amount_mxn >= 0),
  status public.payment_status not null default 'pending',
  enrollment_id uuid references public.enrollments (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index on public.payments (user_id);
create index on public.payments (program_id);
create index on public.payments (enrollment_id);

create trigger set_updated_at before update on public.payments
  for each row execute function public.set_updated_at();

alter table public.payments enable row level security;
revoke all on public.payments from anon, authenticated;
grant select on public.payments to authenticated;
grant select, insert, update, delete on public.payments to service_role;
create policy "payments: students read their own" on public.payments
  for select to authenticated using (user_id = (select auth.uid()));
create policy "payments: staff read" on public.payments
  for select to authenticated using ((select public.is_staff()));

-- The block a user's next purchase of a program starts at (E2 S4; L4: an expired purchase still
-- counts, so a student continues where she left off). One definition for the student's question
-- and for the grant below.
create function public.next_block_for(target uuid, program uuid)
returns integer
language sql
stable
set search_path = ''
as $$
  with bought as (
    select e.block_from, e.block_to
    from public.enrollments e
    where e.user_id = target
      and e.program_id = program
      and e.status in ('active', 'paused', 'expired')
  )
  select case
    when exists (select 1 from bought where block_from is null) then null
    when coalesce((select max(block_to) from bought), 0) >= 12 then null
    else coalesce((select max(block_to) from bought), 0) + 1
  end;
$$;

-- Security definer so it can call next_block_for, which students cannot call; it only answers
-- about the caller.
create or replace function public.next_purchasable_block(program uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select public.next_block_for((select auth.uid()), program);
$$;

-- Grants a paid payment: the next block range of its user, N periods of the program's current
-- months per period (whole program when nothing was bought yet and the offer is the whole program),
-- active from today for the offer's access months. Serialized per user and program so two paid
-- checkouts never take the same blocks (S7, A2).
create function public.grant_payment(payment uuid)
returns public.payments
language plpgsql
set search_path = ''
as $$
declare
  pay public.payments;
  first_block integer;
  last_block integer;
  per_period integer;
  starts date := public.access_today();
  granted uuid;
begin
  select * into strict pay from public.payments where id = payment for update;
  perform pg_advisory_xact_lock(hashtextextended(coalesce(pay.user_id::text, '') || pay.program_id::text, 0));
  -- Only a pending payment is granted, once.
  if pay.status <> 'pending' then
    return pay;
  end if;
  -- The buyer's account was deleted while the voucher was pending: nobody to grant; staff refund it.
  if pay.user_id is null then
    update public.payments set status = 'unfulfilled' where id = payment returning * into pay;
    return pay;
  end if;

  first_block := public.next_block_for(pay.user_id, pay.program_id);
  if first_block is null then
    update public.payments set status = 'unfulfilled' where id = payment returning * into pay;
    return pay;
  end if;

  select months_per_period into strict per_period from public.programs where id = pay.program_id;
  last_block := case
    when pay.offer_periods is null then 12
    else least(first_block + pay.offer_periods * per_period - 1, 12)
  end;

  insert into public.enrollments (user_id, program_id, status, starts_on, ends_on, source, stripe_ref, block_from, block_to)
  values (
    pay.user_id, pay.program_id, 'active', starts,
    (starts + make_interval(months => pay.access_months))::date - 1,
    'stripe', pay.provider_session_id,
    case when first_block = 1 and last_block = 12 then null else first_block end,
    case when first_block = 1 and last_block = 12 then null else last_block end
  )
  returning id into granted;

  update public.payments set status = 'paid', enrollment_id = granted where id = payment returning * into pay;
  return pay;
end;
$$;

-- S3, S4: records a checkout session once (the first event about it copies the offer; later events
-- are matched by session id only, their buyer, offer and amount are not compared), and grants
-- it the first time it is reported paid. Pending stays pending until paid; failed, paid and
-- unfulfilled never change again (Stripe sends no paid event after a failed voucher). Raises
-- no_data_found (P0002) for an unknown offer and null_value_not_allowed (22004) without a buyer.
create function public.record_checkout(session text, buyer uuid, offer uuid, amount numeric, paid boolean)
returns public.payments
language plpgsql
set search_path = ''
as $$
declare
  pay public.payments;
  o public.program_offers;
begin
  if buyer is null then
    raise exception 'checkout % has no buyer', session using errcode = 'null_value_not_allowed';
  end if;
  select * into pay from public.payments where provider_session_id = session for update;
  if not found then
    select * into o from public.program_offers where id = offer;
    if not found then
      raise exception 'unknown offer %', offer using errcode = 'no_data_found';
    end if;
    insert into public.payments (user_id, program_id, offer_id, offer_periods, access_months, provider_session_id, amount_mxn)
    values (buyer, o.program_id, o.id, o.periods, o.access_months, session, amount)
    on conflict (provider_session_id) do nothing
    returning * into pay;
    if pay.id is null then
      select * into strict pay from public.payments where provider_session_id = session for update;
    end if;
  end if;

  if paid and pay.status = 'pending' then
    return public.grant_payment(pay.id);
  end if;
  return pay;
end;
$$;

-- S4: an OXXO voucher that failed or expired. Only a pending checkout fails; unknown sessions are
-- ignored (no row returned).
create function public.fail_checkout(session text)
returns setof public.payments
language plpgsql
set search_path = ''
as $$
begin
  update public.payments set status = 'failed' where provider_session_id = session and status = 'pending';
  return query select * from public.payments where provider_session_id = session;
end;
$$;

-- S7 (A3): an offer never sells more blocks than the program has, neither when it is saved nor
-- when the program's months per period change.
create function public.check_offer_fits_program()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_table_name = 'program_offers' then
    if new.periods is not null
       and new.periods * (select months_per_period from public.programs where id = new.program_id) > 12 then
      raise exception 'offer of % periods sells more than 12 blocks', new.periods using errcode = 'check_violation';
    end if;
  elsif exists (
    select 1 from public.program_offers o
    where o.program_id = new.id and o.periods is not null and o.periods * new.months_per_period > 12
  ) then
    raise exception 'an offer would sell more than 12 blocks with % months per period', new.months_per_period
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger offer_fits_program before insert or update of periods, program_id on public.program_offers
  for each row execute function public.check_offer_fits_program();
create trigger offers_fit_program before update of months_per_period on public.programs
  for each row execute function public.check_offer_fits_program();

revoke execute on function public.next_block_for(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.next_purchasable_block(uuid) from public, anon;
grant execute on function public.next_purchasable_block(uuid) to authenticated;
revoke execute on function public.grant_payment(uuid) from public, anon, authenticated;
revoke execute on function public.record_checkout(text, uuid, uuid, numeric, boolean) from public, anon, authenticated;
revoke execute on function public.fail_checkout(text) from public, anon, authenticated;
revoke execute on function public.check_offer_fits_program() from public, anon, authenticated;
grant execute on function public.next_block_for(uuid, uuid) to service_role;
grant execute on function public.grant_payment(uuid) to service_role;
grant execute on function public.record_checkout(text, uuid, uuid, numeric, boolean) to service_role;
grant execute on function public.fail_checkout(text) to service_role;
