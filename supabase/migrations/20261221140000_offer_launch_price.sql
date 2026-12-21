-- Launch prices (odd/tasks/e27-strength-launch.md S5). An offer can carry a promo price valid through
-- a date (inclusive, Mexico City time); from the next day only the regular price applies, with
-- nobody touching anything. `offer_price` is the one rule for the price in force: the storefront
-- reads it (it is also a PostgREST computed column of program_offers), card checkout quotes it,
-- and `request_transfer` records it. A payment keeps the amount quoted when it started: a Stripe
-- session carries it in its metadata and a transfer stores it, so a promo that ends before she pays
-- changes nothing for her.
alter table public.program_offers
  add column promo_price_mxn numeric(10, 2),
  add column promo_until date,
  add constraint program_offers_promo_both check (num_nonnulls(promo_price_mxn, promo_until) in (0, 2)),
  add constraint program_offers_promo_below_price check (promo_price_mxn is null or (promo_price_mxn >= 0 and promo_price_mxn < price_mxn));

comment on column public.program_offers.promo_price_mxn is 'Launch price, in force through promo_until (inclusive) while below price_mxn.';

-- Security definer: a student calls it through the offers she reads, and `access_today()` is not
-- executable by her role. It reads nothing but the offer row it is given.
create function public.offer_price(o public.program_offers)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when o.promo_price_mxn is not null and public.access_today() <= o.promo_until then o.promo_price_mxn
    else o.price_mxn
  end;
$$;

-- Read by signed-in students (storefront, card checkout) and the service role; closed to visitors.
revoke execute on function public.offer_price(public.program_offers) from public, anon;
grant execute on function public.offer_price(public.program_offers) to authenticated, service_role;

-- S5: a transfer records the price in force when it is requested (same body as 20261204130000,
-- only the amount source changes).
create or replace function public.request_transfer(offer uuid)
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
          'MS-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)), public.offer_price(o))
  returning * into pay;
  return pay;
end;
$$;
