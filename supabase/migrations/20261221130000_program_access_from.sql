-- Pre-sale (odd/tasks/e27-strength-launch.md S4): a program may carry an "access from" date (a
-- Mexico City calendar day). A purchase made before it starts on that date; a purchase made on or
-- after it starts on the payment day, exactly as before. Programs without the date are unchanged.
-- Memberships have their own grant and are not touched.

alter table public.programs add column access_from date;

comment on column public.programs.access_from is 'Purchases of the program start on this date when it is still ahead, Mexico City calendar day (E27 S4). Null = start on the payment day.';

-- Same grant as `program_real_block_count` (the latest definition); only the start changes:
-- greatest(today, access_from). `ends_on` keeps its rule, counted from that start. RLS already
-- ignores an enrollment whose `starts_on` is in the future (`active_enrollments`).
create or replace function public.grant_payment(payment uuid)
returns public.payments
language plpgsql
set search_path = ''
as $$
declare
  pay public.payments;
  first_block integer;
  last_block integer;
  total_blocks integer;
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

  total_blocks := public.program_block_count(pay.program_id);
  select months_per_period, greatest(starts, coalesce(access_from, starts))
    into strict per_period, starts
    from public.programs where id = pay.program_id;
  last_block := case
    when pay.offer_periods is null then total_blocks
    else least(first_block + pay.offer_periods * per_period - 1, total_blocks)
  end;

  insert into public.enrollments (user_id, program_id, status, starts_on, ends_on, source, stripe_ref, block_from, block_to)
  values (
    pay.user_id, pay.program_id, 'active', starts,
    (starts + make_interval(months => pay.access_months))::date - 1,
    case pay.provider when 'transfer' then 'transfer'::public.enrollment_source else 'stripe'::public.enrollment_source end,
    case pay.provider when 'stripe' then pay.provider_session_id end,
    case when first_block = 1 and last_block = total_blocks then null else first_block end,
    case when first_block = 1 and last_block = total_blocks then null else last_block end
  )
  returning id into granted;

  update public.payments set status = 'paid', enrollment_id = granted where id = payment returning * into pay;
  return pay;
end;
$$;

-- The storefront also reads the date. The return type changes, so the function is replaced.
drop function public.storefront_programs();
create function public.storefront_programs()
returns table (id uuid, title text, months_per_period smallint, description_md text, access_from date)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.title, p.months_per_period, p.description_md, p.access_from
  from public.programs p
  where p.is_published
    and exists (select 1 from public.program_offers o where o.program_id = p.id and o.is_active)
  order by p.title;
$$;

revoke execute on function public.storefront_programs() from public, anon;
grant execute on function public.storefront_programs() to authenticated;
