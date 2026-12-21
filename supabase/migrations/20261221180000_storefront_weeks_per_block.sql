-- The storefront prices say how many weeks a block includes and how many in total
-- (odd/tasks/e27-strength-launch.md S5): the program's block length reaches the storefront. The
-- return type changes, so the function is replaced (body of 20261221160000 plus the column).
drop function public.storefront_programs();
create function public.storefront_programs()
returns table (id uuid, title text, months_per_period smallint, description_md text, access_from date, access_mode text, weeks_per_block integer)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.title, p.months_per_period, p.description_md, p.access_from, p.access_mode, p.weeks_per_block::integer
  from public.programs p
  where p.is_published
    and exists (select 1 from public.program_offers o where o.program_id = p.id and o.is_active)
  order by p.title;
$$;

revoke execute on function public.storefront_programs() from public, anon;
grant execute on function public.storefront_programs() to authenticated;
