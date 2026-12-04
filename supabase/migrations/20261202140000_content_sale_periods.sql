-- Sale periods (odd/tasks/e2-sale-periods.md S1-S5). The 12 monthly blocks stay; a program sells
-- them by periods of N months (default 2, a bimester) through offers of consecutive periods, each
-- with its price and access duration. An enrollment stores the block range it bought (both ends
-- null = the whole program, as before), so a later change of months per period does not alter
-- what a student already has. Payments that create enrollments come in E3.

-- S1: months (blocks) per sale period.
alter table public.programs
  add column months_per_period smallint not null default 2 check (months_per_period between 1 and 12);

-- S2: offers. `periods` null = the whole program (stays whole when months per period change).
-- One offer per period count and program; inactive offers stay for staff.
create table public.program_offers (
  id uuid primary key default gen_random_uuid(),
  program_id uuid not null references public.programs (id) on delete cascade,
  title text not null check (length(btrim(title)) > 0),
  periods smallint check (periods >= 1),
  price_mxn numeric(10, 2) not null check (price_mxn >= 0),
  access_months smallint not null check (access_months between 1 and 60),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique nulls not distinct (program_id, periods)
);

create index on public.program_offers (program_id);

create trigger set_updated_at before update on public.program_offers
  for each row execute function public.set_updated_at();

-- The block range an enrollment bought.
alter table public.enrollments
  add column block_from smallint,
  add column block_to smallint,
  add constraint enrollments_block_range check (
    num_nonnulls(block_from, block_to) = 0
    or (num_nonnulls(block_from, block_to) = 2 and block_from between 1 and 12 and block_to between block_from and 12)
  );

comment on column public.enrollments.block_from is 'First block bought; null with block_to = the whole program.';

-- Published programs, readable by the offers policy without widening programs' own RLS.
create function public.program_is_published(program uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select p.is_published from public.programs p where p.id = program), false);
$$;

alter table public.program_offers enable row level security;
revoke all on public.program_offers from anon, authenticated;
grant select, insert, update, delete on public.program_offers to authenticated;
create policy "program_offers: staff manage" on public.program_offers
  for all to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));
create policy "program_offers: signed-in users read active offers of published programs" on public.program_offers
  for select to authenticated using (is_active and public.program_is_published(program_id));

-- S3: a block is unlocked when one of the user's active enrollments bought it and the drip,
-- counted from that enrollment's start and from the first block it bought, has reached it.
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
      and b.position between coalesce(e.block_from, 1) and coalesce(e.block_to, 12)
      and b.position - coalesce(e.block_from, 1) + 1
          <= public.enrollment_current_block(e.starts_on, e.unlock_offset, public.access_today())
  );
end;
$$;

-- S3: what a student with an active enrollment in the program sees of all of it, bought or not:
-- each block's period (by the program's current months per period), number and title, and
-- whether she bought it and has it unlocked. Nothing for anyone without an active enrollment.
create function public.program_outline(program uuid)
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
    exists (select 1 from mine m where b.position between coalesce(m.block_from, 1) and coalesce(m.block_to, 12)),
    public.block_unlocked((select auth.uid()), b.id)
  from public.blocks b
  join public.programs p on p.id = b.program_id
  where b.program_id = program
    and exists (select 1 from mine)
  order by b.position;
$$;

-- S4: purchases go in order. The block the caller's next purchase starts at: 1 when she bought
-- nothing, the block after the last one she bought (active, paused or expired purchases count;
-- pending and refunded do not), null when the whole program or block 12 is already bought.
-- security invoker: students read only their own enrollments.
create function public.next_purchasable_block(program uuid)
returns integer
language sql
stable
set search_path = ''
as $$
  with bought as (
    select e.block_from, e.block_to
    from public.enrollments e
    where e.user_id = (select auth.uid())
      and e.program_id = program
      and e.status in ('active', 'paused', 'expired')
  )
  select case
    when exists (select 1 from bought where block_from is null) then null
    when coalesce((select max(block_to) from bought), 0) >= 12 then null
    else coalesce((select max(block_to) from bought), 0) + 1
  end;
$$;

revoke execute on function public.program_is_published(uuid) from public, anon, authenticated;
grant execute on function public.program_is_published(uuid) to authenticated;
revoke execute on function public.program_outline(uuid) from public, anon;
grant execute on function public.program_outline(uuid) to authenticated;
revoke execute on function public.next_purchasable_block(uuid) from public, anon;
grant execute on function public.next_purchasable_block(uuid) to authenticated;
