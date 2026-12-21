-- Guest checkout (odd/tasks/app-launch-sale.md T2, T3, S2, S3): a card payment made on the public
-- landing before any account exists. The payment identity is the buyer's email: the webhook
-- records it with `record_guest_checkout` (service role, no user, nothing granted) and, the moment
-- she signs in with that same email, `claim_guest_payments` links the payment to her account and
-- grants the enrollment (one block or the whole program) through the same `grant_payment` rule of
-- a signed-in purchase.

alter table public.payments add column email text;

comment on column public.payments.email is
  'Buyer email of a guest checkout (null for a signed-in purchase); the account email links it later.';

-- `claim_guest_payments` reads by the account email; emails are compared lowercased and trimmed.
create index payments_guest_email on public.payments (lower(email)) where email is not null;

-- Records one guest checkout session, like `record_checkout` but without a buyer: the payment
-- keeps `user_id = null` and never grants on its own (a payment without a user must not create
-- an enrollment). Idempotent per session id: later events return the recorded row untouched, so
-- the payment can never end up linked to a different user or amount.
create function public.record_guest_checkout(p_session text, p_email text, p_offer uuid, p_amount integer, p_paid boolean)
returns public.payments
language plpgsql
security definer
set search_path = ''
as $$
declare
  pay public.payments;
  o public.program_offers;
begin
  select * into o from public.program_offers where id = p_offer;
  if not found then
    raise exception 'unknown offer %', p_offer using errcode = 'no_data_found';
  end if;
  select * into pay from public.payments where provider_session_id = p_session for update;
  if found then
    -- A delayed paid replay of a row first recorded pending promotes it to paid so the claim
    -- can grant it; a claimed or already-settled row is returned untouched (finding R3-001).
    if p_paid and pay.status = 'pending' and pay.user_id is null then
      update public.payments set status = 'paid' where id = pay.id returning * into pay;
    end if;
    return pay;
  end if;
  insert into public.payments (user_id, email, program_id, offer_id, offer_periods, access_months, provider, provider_session_id, amount_mxn, status)
  values (
    null,
    nullif(btrim(lower(p_email)), ''),
    o.program_id, o.id, o.periods, o.access_months,
    'stripe', p_session, p_amount,
    case when p_paid then 'paid'::public.payment_status else 'pending'::public.payment_status end
  )
  on conflict (provider_session_id) do nothing
  returning * into pay;
  if pay.id is null then
    select * into strict pay from public.payments where provider_session_id = p_session for update;
  end if;
  return pay;
end;
$$;

-- Links every paid guest payment whose email is the account email to the caller, and grants it
-- through `grant_payment` (the latest definition: it reads the program's real block count and
-- starts on `access_from` while it is ahead). Only payments without a user, paid by card, with
-- no enrollment yet, are claimed, so a signed-in purchase is never touched and nothing is granted
-- on an email mismatch. Idempotent: a claimed payment gets an enrollment, so the next call
-- creates nothing.
create function public.claim_guest_payments()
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
    select id from public.payments
    where user_id is null
      and provider = 'stripe'
      and status = 'paid'
      and enrollment_id is null
      and email is not null
      and lower(btrim(email)) = account_email
    for update
  loop
    -- `grant_payment` only grants a pending payment: the claim hands the payment to her account
    -- and returns it to pending, so the same grant rule of a signed-in purchase runs (it sets it
    -- paid and creates the enrollment for the next block range or the whole program).
    update public.payments set user_id = uid, status = 'pending' where id = payment_row.id;
    perform public.grant_payment(payment_row.id);
    claimed := claimed + 1;
  end loop;
  return claimed;
end;
$$;

revoke execute on function public.record_guest_checkout(text, text, uuid, integer, boolean) from public, anon, authenticated;
revoke execute on function public.claim_guest_payments() from public, anon;
grant execute on function public.record_guest_checkout(text, text, uuid, integer, boolean) to service_role;
grant execute on function public.claim_guest_payments() to authenticated, service_role;
