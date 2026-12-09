-- Membership subscriptions (odd/tasks/e18-membership.md T6, S4). An auto-renewing card subscription
-- keeps one membership row; each paid Stripe invoice creates it (first invoice) or moves its end to
-- the end of the paid period (renewals) and extends or resumes her started programs through
-- apply_membership. Nothing else extends it: a failed renewal produces no paid invoice, so access
-- ends on ends_on. The server (Stripe webhook, service role) is the only caller.

-- S4: record one paid invoice of a subscription, keyed by the Stripe invoice id so a replay records
-- nothing new. `period_end` is the last day of access: the day the paid period ends and the next
-- invoice is due, so a renewal charged hours later never leaves a gap. A lapsed membership that is
-- paid late starts a new stretch today, so the days without membership do not count for her
-- programs (S6). Not a card_recurring price: no_data_found.
create function public.record_subscription_invoice(
  invoice text, subscription text, customer text, buyer uuid, price uuid, amount numeric, period_end date
)
returns public.membership_payments
language plpgsql
security definer
set search_path = ''
as $$
declare
  pr public.membership_prices;
  pay public.membership_payments;
  m public.memberships;
  today date := public.access_today();
begin
  if buyer is null then
    raise exception 'a subscription invoice needs its buyer' using errcode = 'null_value_not_allowed';
  end if;
  select * into pr from public.membership_prices where id = price and payment_type = 'card_recurring';
  if not found then
    raise exception 'price % is not a subscription price', price using errcode = 'no_data_found';
  end if;

  -- One writer per subscription: two invoices (or a replay) never interleave.
  perform pg_advisory_xact_lock(hashtextextended(subscription, 4));
  select * into pay from public.membership_payments where provider_ref = invoice;
  if found then
    return pay;
  end if;

  select * into m from public.memberships where stripe_subscription_id = subscription for update;
  if not found then
    insert into public.memberships (user_id, plan_id, period, payment_type, starts_on, ends_on, auto_renew, stripe_subscription_id, stripe_customer_id)
    values (buyer, pr.plan_id, pr.period, 'card_recurring', today, greatest(period_end, today), true, subscription, customer)
    returning * into m;
  else
    update public.memberships
    set status = 'active',
        starts_on = case when ends_on < today then today else starts_on end,
        ends_on = greatest(ends_on, period_end),
        stripe_customer_id = coalesce(customer, stripe_customer_id)
    where id = m.id
    returning * into m;
  end if;

  insert into public.membership_payments (user_id, plan_id, period, payment_type, provider, provider_ref, amount_mxn, status, membership_id)
  values (buyer, pr.plan_id, pr.period, 'card_recurring', 'stripe', invoice, amount, 'paid', m.id)
  returning * into pay;
  perform public.apply_membership(m.id);
  return pay;
end;
$$;

-- S4: the subscription renews (renew = true) or stops renewing (renew = false: she cancelled at the period end, or
-- Stripe ended it). Access is never touched: it lasts until ends_on. An unknown subscription is
-- ignored (the event can arrive before its first invoice).
create function public.set_subscription_auto_renew(subscription text, renew boolean)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.memberships set auto_renew = renew
  where stripe_subscription_id = subscription and payment_type = 'card_recurring';
$$;

revoke execute on function public.record_subscription_invoice(text, text, text, uuid, uuid, numeric, date) from public, anon, authenticated;
revoke execute on function public.set_subscription_auto_renew(text, boolean) from public, anon, authenticated;
grant execute on function public.record_subscription_invoice(text, text, text, uuid, uuid, numeric, date) to service_role;
grant execute on function public.set_subscription_auto_renew(text, boolean) to service_role;
