-- Real block count (odd/tasks/e17-real-block-count.md S2-S4): a program is as long as the blocks
-- it has. Removes the 12-block ceiling: every range that said "12" reads the program's real
-- block count instead, and no table check or offer trigger caps a program at 12 blocks.
-- Existing 12-block programs behave exactly as before. `months_per_period` and `fatigue_weeks`
-- keep their 1..12 range (a period length and a number of weeks, not a block count).

-- The number of blocks a program has (its last position; 0 without blocks). Security definer so a
-- student, who sees only the blocks unlocked for her, still gets the program's real count.
create function public.program_block_count(program uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select max(b.position) from public.blocks b where b.program_id = program), 0)::integer;
$$;

revoke execute on function public.program_block_count(uuid) from public, anon;
grant execute on function public.program_block_count(uuid) to authenticated, service_role;

-- Table checks: positions and ranges start at 1 and have no upper bound.
alter table public.blocks drop constraint blocks_position_check;
alter table public.blocks add constraint blocks_position_check check (position >= 1);

alter table public.enrollments drop constraint enrollments_block_range;
alter table public.enrollments add constraint enrollments_block_range check (
  num_nonnulls(block_from, block_to) = 0
  or (num_nonnulls(block_from, block_to) = 2 and block_from >= 1 and block_to >= block_from)
);

alter table public.workout_sessions drop constraint workout_sessions_block_position_check;
alter table public.workout_sessions add constraint workout_sessions_block_position_check check (block_position >= 1);

alter table public.check_ins drop constraint check_ins_block_position_check;
alter table public.check_ins add constraint check_ins_block_position_check check (block_position >= 1);

-- The offer-fit trigger only rejected offers selling more than 12 blocks; the grant now clamps to
-- the program's last block, so it and its function go.
drop trigger offer_fits_program on public.program_offers;
drop trigger offers_fit_program on public.programs;
drop function public.check_offer_fits_program();

-- Drip (§5.2): current_block = floor(days since starts_on / 28) + 1, plus the coach override
-- (0 means nothing unlocked yet, including before starts_on). No longer capped at 12: callers
-- bound it by the last block of the program or of the bought range. Pure, so the UI can show the
-- same number.
create or replace function public.enrollment_current_block(starts_on date, unlock_offset integer, today date)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case
    when today < starts_on then 0
    else greatest(0, (today - starts_on) / 28 + 1 + unlock_offset)
  end;
$$;

-- A block is unlocked when one of the user's active enrollments bought it (no range = every
-- block the program has) and the drip, counted from that enrollment's first block, has reached it.
create or replace function public.block_unlocked(target uuid, block uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null and target <> (select auth.uid()) and not public.is_staff() then
    return false;
  end if;
  return exists (
    select 1
    from public.blocks b
    join public.active_enrollments(target) e on e.program_id = b.program_id
    where b.id = block
      and b.position between coalesce(e.block_from, 1) and coalesce(e.block_to, public.program_block_count(b.program_id))
      and b.position - coalesce(e.block_from, 1) + 1
          <= public.enrollment_current_block(e.starts_on, e.unlock_offset, public.access_today())
  );
end;
$$;

create or replace function public.program_outline(program uuid)
returns table (period integer, block_position integer, block_title text, purchased boolean, unlocked boolean)
language sql
stable
security definer
set search_path = ''
as $$
  with mine as (
    select e.block_from, e.block_to
    from public.active_enrollments((select auth.uid())) e
    where e.program_id = program
  )
  select
    (b.position - 1) / p.months_per_period + 1,
    b.position::integer,
    b.title,
    exists (select 1 from mine m
            where b.position between coalesce(m.block_from, 1) and coalesce(m.block_to, public.program_block_count(program))),
    public.block_unlocked((select auth.uid()), b.id)
  from public.blocks b
  join public.programs p on p.id = b.program_id
  where b.program_id = program
    and exists (select 1 from mine)
  order by b.position;
$$;

-- The block a user's next purchase of a program starts at: null when the whole program or its last
-- block is already bought, or when the program has no blocks.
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
  )
  select case
    when exists (select 1 from bought where block_from is null) then null
    when coalesce((select max(block_to) from bought), 0) >= public.program_block_count(program) then null
    else coalesce((select max(block_to) from bought), 0) + 1
  end;
$$;

-- Same grant as before (transfer_payments), but the last block is the program's, not 12.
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
  select months_per_period into strict per_period from public.programs where id = pay.program_id;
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

-- Where an enrollment is today: block position and week in the block. Takes the program's block
-- count (no range = every block the program has) instead of the former 12. The drip never goes
-- past the last block; once she is past it she stays on its week 4. No row when nothing is
-- unlocked yet. Replaces the 5-argument version.
drop function public.enrollment_position(date, integer, integer, integer, date);
create function public.enrollment_position(
  starts_on date, unlock_offset integer, block_from integer, block_to integer, today date, block_count integer)
returns table (block_position integer, week integer)
language sql
immutable
set search_path = ''
as $$
  with d as (
    select (today - starts_on) as days,
           ((today - starts_on) / 28 + 1 + unlock_offset) as raw_drip,
           coalesce(block_from, 1) as first,
           least(coalesce(block_to, block_count), block_count) as last
  ), p as (
    select d.*, greatest(0, least(d.raw_drip, block_count)) as drip from d where d.days >= 0
  )
  select
    case when p.first + p.drip - 1 > p.last or p.raw_drip > p.drip then least(p.first + p.drip - 1, p.last)
         else p.first + p.drip - 1 end,
    case when p.first + p.drip - 1 > p.last or p.raw_drip > p.drip then 4
         else (p.days % 28) / 7 + 1 end
  from p
  where p.drip > 0;
$$;

revoke execute on function public.enrollment_position(date, integer, integer, integer, date, integer) from public, anon;
grant execute on function public.enrollment_position(date, integer, integer, integer, date, integer) to authenticated;

create or replace function public.check_in_is_current(
  enrollment uuid, check_scope public.check_in_scope, block integer, check_week integer)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.active_enrollments((select auth.uid())) e
    cross join lateral public.enrollment_position(
      e.starts_on, e.unlock_offset, e.block_from, e.block_to, public.access_today(),
      public.program_block_count(e.program_id)) p
    where e.id = enrollment
      and p.block_position = block
      and p.week = check_week
      and (check_scope = 'week' or check_week = 4)
  );
$$;
