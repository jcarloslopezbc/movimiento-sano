-- Membership grants (odd/tasks/e18-membership.md T2, S3, S5, S6, S7).
-- A paid prepaid card checkout or a confirmed transfer grants a membership: from today, or, when she
-- already has the same plan active, from the day after it ends. A member starts a program of her
-- plan as an ordinary enrollment (source membership) that ends when her memberships end, so every
-- existing access rule applies. Each new membership extends her started programs of that plan;
-- after a lapse their start moves forward by the days without membership, so she resumes where she
-- was. Membership enrollments are not purchases: next_block_for ignores them.

-- S5, S6: extend the user's started programs of the membership's plan up to its end. After a gap,
-- starts_on moves forward by the days without membership (the drip counts from starts_on).
create function public.apply_membership(membership uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.memberships;
begin
  select * into strict m from public.memberships where id = membership;
  update public.enrollments e
  set starts_on = e.starts_on + greatest(m.starts_on - e.ends_on - 1, 0),
      ends_on = m.ends_on,
      membership_id = m.id
  where e.user_id = m.user_id
    and e.membership_id is not null
    and e.status = 'active'
    and e.ends_on < m.ends_on
    and e.program_id in (select pp.program_id from public.membership_plan_programs pp where pp.plan_id = m.plan_id);
end;
$$;

-- S3: grant a pending prepaid payment (card or transfer) once. A missing buyer leaves it unfulfilled
-- for staff to refund; any other state is returned unchanged.
create function public.grant_membership_payment(payment uuid)
returns public.membership_payments
language plpgsql
security definer
set search_path = ''
as $$
declare
  pay public.membership_payments;
  starts date;
  granted public.memberships;
begin
  select * into pay from public.membership_payments where id = payment for update;
  if not found then
    raise exception 'membership payment % does not exist', payment using errcode = 'no_data_found';
  end if;
  if pay.status <> 'pending' then
    return pay;
  end if;
  if pay.payment_type = 'card_recurring' then
    raise exception 'a subscription is granted by its invoices' using errcode = 'feature_not_supported';
  end if;
  if pay.user_id is null then
    update public.membership_payments set status = 'unfulfilled' where id = payment returning * into pay;
    return pay;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(pay.user_id::text || pay.plan_id::text, 2));
  starts := greatest(
    public.access_today(),
    coalesce(
      (select max(m.ends_on) + 1 from public.memberships m
        where m.user_id = pay.user_id and m.plan_id = pay.plan_id and m.status = 'active' and m.ends_on >= public.access_today()),
      public.access_today()
    )
  );
  insert into public.memberships (user_id, plan_id, period, payment_type, starts_on, ends_on)
  values (pay.user_id, pay.plan_id, pay.period, pay.payment_type, starts,
          (starts + make_interval(months => public.membership_period_months(pay.period)))::date - 1)
  returning * into granted;

  update public.membership_payments set status = 'paid', membership_id = granted.id
  where id = payment returning * into pay;
  perform public.apply_membership(granted.id);
  return pay;
end;
$$;

-- S3: record a prepaid card Checkout session (webhook, service role), keyed by its session id so a
-- replay records nothing new; grants when paid. Unknown session + not a card price: no_data_found.
create function public.record_membership_checkout(session text, buyer uuid, price uuid, amount numeric, paid boolean)
returns public.membership_payments
language plpgsql
security definer
set search_path = ''
as $$
declare
  pay public.membership_payments;
  pr public.membership_prices;
begin
  if buyer is null then
    raise exception 'a membership checkout needs its buyer' using errcode = 'null_value_not_allowed';
  end if;
  select * into pay from public.membership_payments where provider_ref = session for update;
  if not found then
    select * into pr from public.membership_prices where id = price and payment_type = 'card';
    if not found then
      raise exception 'price % is not a card price', price using errcode = 'no_data_found';
    end if;
    insert into public.membership_payments (user_id, plan_id, period, payment_type, provider, provider_ref, amount_mxn)
    values (buyer, pr.plan_id, pr.period, 'card', 'stripe', session, amount)
    on conflict (provider_ref) do nothing;
    select * into strict pay from public.membership_payments where provider_ref = session for update;
  end if;
  if paid and pay.status = 'pending' then
    pay := public.grant_membership_payment(pay.id);
  end if;
  return pay;
end;
$$;

-- S3: the caller requests a transfer of a membership price. Returns her pending transfer of that
-- plan, period and payment type when she has one; refuses when transfers are off (55000) or the price
-- is not an active transfer price of a plan on sale (P0002).
create function public.request_membership_transfer(price uuid)
returns public.membership_payments
language plpgsql
security definer
set search_path = ''
as $$
declare
  buyer uuid := (select auth.uid());
  pr public.membership_prices;
  pay public.membership_payments;
begin
  if buyer is null then
    raise exception 'sign in to request a transfer' using errcode = 'insufficient_privilege';
  end if;
  if not coalesce((select transfer_enabled from public.payment_settings), false) then
    raise exception 'transfers are disabled' using errcode = 'object_not_in_prerequisite_state';
  end if;
  select * into pr from public.membership_prices
  where id = price and payment_type = 'transfer' and is_active and public.membership_plan_is_active(plan_id);
  if not found then
    raise exception 'price % is not on sale by transfer', price using errcode = 'no_data_found';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(buyer::text || pr.id::text, 2));
  select * into pay from public.membership_payments
  where user_id = buyer and plan_id = pr.plan_id and period = pr.period and provider = 'transfer' and status = 'pending';
  if found then
    return pay;
  end if;

  insert into public.membership_payments (user_id, plan_id, period, payment_type, provider, provider_ref, amount_mxn)
  values (buyer, pr.plan_id, pr.period, 'transfer', 'transfer',
          'MS-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)), pr.price_mxn)
  returning * into pay;
  return pay;
end;
$$;

-- S3: staff confirm a received membership transfer (grants once).
create function public.confirm_membership_transfer(payment uuid)
returns public.membership_payments
language plpgsql
security definer
set search_path = ''
as $$
declare
  pay public.membership_payments;
begin
  if not public.is_staff() then
    raise exception 'only staff confirm transfers' using errcode = 'insufficient_privilege';
  end if;
  select * into strict pay from public.membership_payments where id = payment and provider = 'transfer';
  return public.grant_membership_payment(pay.id);
end;
$$;

-- S3: staff reject a membership transfer that never arrived (only a pending one).
create function public.reject_membership_transfer(payment uuid)
returns public.membership_payments
language plpgsql
security definer
set search_path = ''
as $$
declare
  pay public.membership_payments;
begin
  if not public.is_staff() then
    raise exception 'only staff reject transfers' using errcode = 'insufficient_privilege';
  end if;
  update public.membership_payments set status = 'failed'
  where id = payment and provider = 'transfer' and status = 'pending';
  select * into strict pay from public.membership_payments where id = payment and provider = 'transfer';
  return pay;
end;
$$;

-- S5: the caller starts (or continues) a program. An active membership enrollment of it, or an
-- active purchase of the whole program, is returned as is (never duplicated); a partial purchase
-- does not hide her membership. Otherwise she needs a current membership whose plan
-- includes the published program (P0002): a lapsed membership enrollment of it resumes (its start
-- moves by the days without membership), else a new enrollment starts today. It ends when her
-- memberships including that program end.
create function public.start_membership_program(program uuid)
returns public.enrollments
language plpgsql
security definer
set search_path = ''
as $$
declare
  buyer uuid := (select auth.uid());
  today date := public.access_today();
  current_membership public.memberships;
  covered_until date;
  e public.enrollments;
begin
  if buyer is null then
    raise exception 'sign in to start a program' using errcode = 'insufficient_privilege';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(buyer::text || program::text, 3));

  select * into e from public.enrollments
  where user_id = buyer and program_id = program and status = 'active'
    and starts_on <= today and (ends_on is null or ends_on >= today)
    and (membership_id is not null or block_from is null)
  order by starts_on desc
  limit 1;
  if found then
    return e;
  end if;

  select m.* into current_membership
  from public.memberships m
  join public.membership_plan_programs pp on pp.plan_id = m.plan_id and pp.program_id = program
  where m.user_id = buyer and m.status = 'active' and m.starts_on <= today and m.ends_on >= today
    and public.program_is_published(program)
  order by m.ends_on desc
  limit 1;
  if not found then
    raise exception 'no current membership includes program %', program using errcode = 'no_data_found';
  end if;
  select max(m.ends_on) into covered_until
  from public.memberships m
  join public.membership_plan_programs pp on pp.plan_id = m.plan_id and pp.program_id = program
  where m.user_id = buyer and m.status = 'active' and m.ends_on >= today;

  update public.enrollments
  set starts_on = starts_on + greatest(today - ends_on - 1, 0),
      ends_on = covered_until,
      membership_id = current_membership.id
  where id = (
    select id from public.enrollments
    where user_id = buyer and program_id = program and status = 'active' and membership_id is not null
    order by ends_on desc
    limit 1
  )
  returning * into e;
  if found then
    return e;
  end if;

  insert into public.enrollments (user_id, program_id, status, starts_on, ends_on, source, membership_id)
  values (buyer, program, 'active', today, covered_until, 'membership', current_membership.id)
  returning * into e;
  return e;
end;
$$;

-- S7: membership enrollments are not purchases, so they never close a program's sale.
create or replace function public.next_block_for(target uuid, program uuid)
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
      and e.membership_id is null
  )
  select case
    when exists (select 1 from bought where block_from is null) then null
    when coalesce((select max(block_to) from bought), 0) >= public.program_block_count(program) then null
    else coalesce((select max(block_to) from bought), 0) + 1
  end;
$$;

-- Membership enrollments always end with their membership.
alter table public.enrollments
  add constraint enrollments_membership_source check (
    (membership_id is null) = (source <> 'membership') and (membership_id is null or ends_on is not null)
  );

revoke execute on function public.apply_membership(uuid) from public, anon, authenticated;
revoke execute on function public.grant_membership_payment(uuid) from public, anon, authenticated;
revoke execute on function public.record_membership_checkout(text, uuid, uuid, numeric, boolean) from public, anon, authenticated;
revoke execute on function public.request_membership_transfer(uuid) from public, anon;
revoke execute on function public.confirm_membership_transfer(uuid) from public, anon;
revoke execute on function public.reject_membership_transfer(uuid) from public, anon;
revoke execute on function public.start_membership_program(uuid) from public, anon;
grant execute on function public.apply_membership(uuid) to service_role;
grant execute on function public.grant_membership_payment(uuid) to service_role;
grant execute on function public.record_membership_checkout(text, uuid, uuid, numeric, boolean) to service_role;
grant execute on function public.request_membership_transfer(uuid) to authenticated;
grant execute on function public.confirm_membership_transfer(uuid) to authenticated;
grant execute on function public.reject_membership_transfer(uuid) to authenticated;
grant execute on function public.start_membership_program(uuid) to authenticated;
