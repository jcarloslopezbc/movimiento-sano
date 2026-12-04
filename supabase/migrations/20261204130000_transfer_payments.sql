-- Bank transfers (odd/tasks/e3-payments.md S4, S8; L9-L11). Staff keep one row of transfer details
-- (CLABE, bank, recipient) and switch transfers on; a signed-in student requests a transfer of an
-- active offer and gets a pending payment whose reference goes in the transfer concept; staff
-- confirm it when the money arrives (the same grant as a card) or reject it.

alter type public.enrollment_source add value 'transfer';

-- payments.provider_session_id holds the Stripe Checkout session id or the transfer reference.
alter table public.payments drop constraint payments_provider_check;
alter table public.payments add constraint payments_provider_check check (provider in ('stripe', 'transfer'));
comment on column public.payments.provider_session_id is
  'Stripe Checkout session id, or the transfer reference (MS-XXXXXXXX) the student writes in the transfer concept.';

-- S8: one row of transfer details.
create table public.payment_settings (
  id boolean primary key default true check (id),
  transfer_enabled boolean not null default false,
  clabe text check (clabe ~ '^[0-9]{18}$'),
  bank text check (length(btrim(bank)) > 0),
  recipient text check (length(btrim(recipient)) > 0),
  updated_at timestamptz not null default now(),
  check (not transfer_enabled or num_nonnulls(clabe, bank, recipient) = 3)
);

insert into public.payment_settings default values;

create trigger set_updated_at before update on public.payment_settings
  for each row execute function public.set_updated_at();

alter table public.payment_settings enable row level security;
revoke all on public.payment_settings from anon, authenticated;
grant select, update on public.payment_settings to authenticated;
create policy "payment_settings: signed-in users read" on public.payment_settings
  for select to authenticated using (true);
create policy "payment_settings: staff update" on public.payment_settings
  for update to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));

-- Enrollments record how they were paid; the Stripe reference only for cards.
create or replace function public.grant_payment(payment uuid)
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
  -- The buyer's account was deleted while the payment was pending: nobody to grant; staff refund it.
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
    case pay.provider when 'transfer' then 'transfer'::public.enrollment_source else 'stripe'::public.enrollment_source end,
    case pay.provider when 'stripe' then pay.provider_session_id end,
    case when first_block = 1 and last_block = 12 then null else first_block end,
    case when first_block = 1 and last_block = 12 then null else last_block end
  )
  returning id into granted;

  update public.payments set status = 'paid', enrollment_id = granted where id = payment returning * into pay;
  return pay;
end;
$$;

-- S4: the caller requests a transfer of an offer. Returns her pending transfer of that offer when
-- she already has one; refuses when transfers are off (55000), the offer is not on sale in a
-- published program (P0002) or nothing is left to buy (23514).
create function public.request_transfer(offer uuid)
returns public.payments
language plpgsql
security definer
set search_path = ''
as $$
declare
  buyer uuid := (select auth.uid());
  o public.program_offers;
  pay public.payments;
begin
  if buyer is null then
    raise exception 'sign in to request a transfer' using errcode = 'insufficient_privilege';
  end if;
  if not coalesce((select transfer_enabled from public.payment_settings), false) then
    raise exception 'transfers are disabled' using errcode = 'object_not_in_prerequisite_state';
  end if;
  select * into o from public.program_offers
  where id = offer and is_active and public.program_is_published(program_id);
  if not found then
    raise exception 'offer % is not on sale', offer using errcode = 'no_data_found';
  end if;
  if public.next_block_for(buyer, o.program_id) is null then
    raise exception 'nothing left to buy in program %', o.program_id using errcode = 'check_violation';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(buyer::text || o.id::text, 1));
  select * into pay from public.payments
  where user_id = buyer and offer_id = o.id and provider = 'transfer' and status = 'pending';
  if found then
    return pay;
  end if;

  insert into public.payments (user_id, program_id, offer_id, offer_periods, access_months, provider, provider_session_id, amount_mxn)
  values (buyer, o.program_id, o.id, o.periods, o.access_months, 'transfer',
          'MS-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)), o.price_mxn)
  returning * into pay;
  return pay;
end;
$$;

-- S4: staff confirm a received transfer (grants once; any other state is returned unchanged).
create function public.confirm_transfer(payment uuid)
returns public.payments
language plpgsql
security definer
set search_path = ''
as $$
declare
  pay public.payments;
begin
  if not public.is_staff() then
    raise exception 'only staff confirm transfers' using errcode = 'insufficient_privilege';
  end if;
  select * into strict pay from public.payments where id = payment and provider = 'transfer';
  return public.grant_payment(pay.id);
end;
$$;

-- S4: staff reject a transfer that never arrived (only a pending one).
create function public.reject_transfer(payment uuid)
returns public.payments
language plpgsql
security definer
set search_path = ''
as $$
declare
  pay public.payments;
begin
  if not public.is_staff() then
    raise exception 'only staff reject transfers' using errcode = 'insufficient_privilege';
  end if;
  update public.payments set status = 'failed'
  where id = payment and provider = 'transfer' and status = 'pending';
  select * into strict pay from public.payments where id = payment and provider = 'transfer';
  return pay;
end;
$$;

revoke execute on function public.request_transfer(uuid) from public, anon;
grant execute on function public.request_transfer(uuid) to authenticated;
revoke execute on function public.confirm_transfer(uuid) from public, anon;
grant execute on function public.confirm_transfer(uuid) to authenticated;
revoke execute on function public.reject_transfer(uuid) from public, anon;
grant execute on function public.reject_transfer(uuid) to authenticated;
