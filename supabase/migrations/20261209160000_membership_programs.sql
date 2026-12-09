-- "Mis programas" (odd/tasks/e18-membership.md T5, S5, S8): the programs of her current memberships with
-- her enrollment in each, and the program she chose to continue, which Today shows.

-- Set when she starts or continues a program; the readers of "her active enrollment" prefer the latest
-- chosen, then the latest started (this also settles a purchase and a membership enrollment starting
-- the same day).
alter table public.enrollments add column selected_at timestamptz;

comment on column public.enrollments.selected_at is 'When the student last chose to continue this program; null = never chosen.';

-- Her catalogue: the published programs of the plans of her current memberships (active, today within
-- its dates), one row per program, by title. A student cannot read a program she has not started, and
-- a plan off sale keeps serving its members, so this runs as the owner for the caller only.
create function public.my_membership_programs()
returns table (
  program_id uuid,
  program_title text,
  plan_title text,
  membership_ends_on date,
  enrollment_id uuid,
  enrollment_starts_on date
)
language sql
stable
security definer
set search_path = ''
as $$
  with caller as (select (select auth.uid()) as id, public.access_today() as today),
  offered as (
    -- A program in several of her plans shows once, with the plan that covers her longest.
    select distinct on (p.id) p.id as program_id, p.title as program_title, pl.title as plan_title, m.ends_on
    from caller c
    join public.memberships m on m.user_id = c.id and m.status = 'active' and m.starts_on <= c.today and m.ends_on >= c.today
    join public.membership_plans pl on pl.id = m.plan_id
    join public.membership_plan_programs pp on pp.plan_id = m.plan_id
    join public.programs p on p.id = pp.program_id and public.program_is_published(p.id)
    order by p.id, m.ends_on desc, pl.title
  )
  select o.program_id, o.program_title, o.plan_title, o.ends_on, e.id, e.starts_on
  from offered o
  cross join caller c
  left join lateral (
    -- Her active enrollment of it: a membership one or a purchase of the whole program (a partial
    -- purchase does not count, as in start_membership_program).
    select x.id, x.starts_on
    from public.enrollments x
    where x.user_id = c.id and x.program_id = o.program_id and x.status = 'active'
      and x.starts_on <= c.today and (x.ends_on is null or x.ends_on >= c.today)
      and (x.membership_id is not null or x.block_from is null)
    order by x.starts_on desc
    limit 1
  ) e on true
  order by o.program_title, o.program_id;
$$;

-- Continue a program: her own active, current enrollment becomes the one Today shows.
create function public.select_program(enrollment uuid)
returns public.enrollments
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  e public.enrollments;
begin
  if caller is null then
    raise exception 'sign in to continue a program' using errcode = 'insufficient_privilege';
  end if;
  update public.enrollments
  set selected_at = now()
  where id = enrollment and user_id = caller and status = 'active'
    and starts_on <= public.access_today() and (ends_on is null or ends_on >= public.access_today())
  returning * into e;
  if not found then
    raise exception 'no active enrollment %', enrollment using errcode = 'no_data_found';
  end if;
  return e;
end;
$$;

-- The same function as in 20261209140000_membership_grants.sql, now marking the enrollment it returns
-- or creates as the one she chose.
create or replace function public.start_membership_program(program uuid)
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
    update public.enrollments set selected_at = now() where id = e.id returning * into e;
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
      membership_id = current_membership.id,
      selected_at = now()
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

  insert into public.enrollments (user_id, program_id, status, starts_on, ends_on, source, membership_id, selected_at)
  values (buyer, program, 'active', today, covered_until, 'membership', current_membership.id, now())
  returning * into e;
  return e;
end;
$$;

revoke execute on function public.my_membership_programs() from public, anon;
revoke execute on function public.select_program(uuid) from public, anon;
grant execute on function public.my_membership_programs() to authenticated;
grant execute on function public.select_program(uuid) to authenticated;
