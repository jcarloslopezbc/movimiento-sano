-- Guest transfer (odd/tasks/app-launch-sale.md T6, S6): the launch landing sells the transfer
-- option to visitors with no account. `request_guest_transfer` (service role only) records the
-- pending payment under her email, like the app's `request_transfer` but without a buyer; staff
-- confirm it and it is marked paid with no enrollment, because there is no account to grant yet;
-- `claim_guest_payments` then links it (with the guest card payments of 20261221180000) the moment
-- she creates her account with that email, and the grant runs through the same `grant_payment`.

-- S6: a guest asks for a transfer of an offer. Returns the one already pending for her email and
-- the offer while it waits; refuses when transfers are off (55000), the offer is not on sale in a
-- published program (P0002) or the email is blank (22023).
create function public.request_guest_transfer(p_offer uuid, p_email text)
returns public.payments
language plpgsql
security definer
set search_path = ''
as $$
declare
  o public.program_offers;
  pay public.payments;
  buyer_email text := nullif(btrim(lower(p_email)), '');
begin
  if not coalesce((select transfer_enabled from public.payment_settings), false) then
    raise exception 'transfers are disabled' using errcode = 'object_not_in_prerequisite_state';
  end if;
  if buyer_email is null then
    raise exception 'a guest transfer needs the buyer email' using errcode = '22023';
  end if;
  select * into o from public.program_offers
  where id = p_offer and is_active and public.program_is_published(program_id);
  if not found then
    raise exception 'offer % is not on sale', p_offer using errcode = 'no_data_found';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(buyer_email || o.id::text, 1));
  -- Any pending guest transfer of this email and offer is reused, even after the claim linked
  -- it to her account (finding R4-001): resubmitting the form must never create a second
  -- reference for the same purchase.
  select * into pay from public.payments
  where email = buyer_email and offer_id = o.id
    and provider = 'transfer' and status = 'pending';
  if found then
    return pay;
  end if;

  insert into public.payments (user_id, email, program_id, offer_id, offer_periods, access_months, provider, provider_session_id, amount_mxn, status)
  values (null, buyer_email, o.program_id, o.id, o.periods, o.access_months, 'transfer',
          'MS-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)), public.offer_price(o),
          'pending'::public.payment_status)
  returning * into pay;
  return pay;
end;
$$;

-- S4: staff confirm a received transfer (grants once; any other state is returned unchanged).
-- Body of 20261204130000 plus the guest branch: a transfer without a user cannot be granted
-- (`grant_payment` would leave it `unfulfilled` with nobody to grant), so staff only mark it
-- received and the account created later with the payment email claims it
-- (`claim_guest_payments`, 20261221180000).
create or replace function public.confirm_transfer(payment uuid)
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
  -- Lock the row: a concurrent `claim_guest_payments` must not link the payment between our read
  -- and our update, or the transfer would end up owned, paid and without an enrollment. Under
  -- READ COMMITTED, FOR UPDATE waits for the claim and re-reads its committed row.
  select * into strict pay from public.payments where id = payment and provider = 'transfer' for update;
  if pay.user_id is null and pay.email is not null then
    if pay.status = 'pending' then
      update public.payments set status = 'paid' where id = pay.id returning * into pay;
    end if;
    return pay;
  end if;
  -- A userless row without a guest email (an account was deleted) is not a guest transfer:
  -- `grant_payment` leaves it unfulfilled, like before this migration.
  return public.grant_payment(pay.id);
end;
$$;

-- Body of 20261221180000: the claim now links bank transfers too (T6), and the matching rows are
-- read in a deterministic order (created_at, id) so the grants always happen in the same order.
-- A pending payment only changes hands (staff confirmation grants it later); a paid one is handed
-- to her account and returned to pending, so the same grant rule of a signed-in purchase runs.
create or replace function public.claim_guest_payments()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  account_email text;
  payment_row record;
  claimed integer := 0;
begin
  if uid is null then
    return 0;
  end if;
  select lower(btrim(email)) into account_email from auth.users where id = uid;
  if account_email is null then
    return 0;
  end if;
  for payment_row in
    select id, status from public.payments
    where user_id is null
      and provider in ('stripe', 'transfer')
      -- Pending transfers are linked so staff confirmation grants them later; pending Stripe
      -- rows are never claimed because claiming them would strand a delayed paid session
      -- (finding R3-001). A pending card row is claimed once the paid replay marks it paid.
      and (status = 'paid' or (status = 'pending' and provider = 'transfer'))
      and enrollment_id is null
      and email is not null
      and lower(btrim(email)) = account_email
    order by created_at, id
    for update
  loop
    if payment_row.status = 'pending' then
      update public.payments set user_id = uid where id = payment_row.id;
    else
      update public.payments set user_id = uid, status = 'pending' where id = payment_row.id;
      perform public.grant_payment(payment_row.id);
    end if;
    claimed := claimed + 1;
  end loop;
  return claimed;
end;
$$;

revoke execute on function public.request_guest_transfer(uuid, text) from public, anon, authenticated;
grant execute on function public.request_guest_transfer(uuid, text) to service_role;
