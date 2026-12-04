-- Storefront (odd/tasks/e3-payments.md S2, L19). A student reads a program row only once enrolled,
-- but before her first purchase she needs the title and the months per period of what is on sale.
-- This exposes exactly that, for published programs with an active offer, without widening the
-- programs policy.
create function public.storefront_programs()
returns table (id uuid, title text, months_per_period smallint)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.title, p.months_per_period
  from public.programs p
  where p.is_published
    and exists (select 1 from public.program_offers o where o.program_id = p.id and o.is_active)
  order by p.title;
$$;

revoke execute on function public.storefront_programs() from public, anon;
grant execute on function public.storefront_programs() to authenticated;
