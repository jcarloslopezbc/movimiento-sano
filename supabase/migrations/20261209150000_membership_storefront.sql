-- Plans on sale in the storefront (odd/tasks/e18-membership.md T4, S8). A student reads programs only
-- once enrolled (or through storefront_programs when a program has an offer), so the storefront
-- could not name the programs of a plan. This lists the published programs of every plan on sale
-- with their titles, and nothing else of those programs.
create function public.membership_plan_programs_on_sale()
returns table (plan_id uuid, program_id uuid, title text)
language sql
stable
security definer
set search_path = ''
as $$
  select pp.plan_id, p.id, p.title
  from public.membership_plan_programs pp
  join public.membership_plans mp on mp.id = pp.plan_id and mp.is_active
  join public.programs p on p.id = pp.program_id and p.is_published
  order by p.title;
$$;

revoke execute on function public.membership_plan_programs_on_sale() from public, anon;
grant execute on function public.membership_plan_programs_on_sale() to authenticated, service_role;
