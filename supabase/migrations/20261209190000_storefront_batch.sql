-- The storefront asks about every program on sale at once (odd/tasks/e18-membership.md L21). It called
-- next_purchasable_block and program_block_count once per program in parallel, which exhausts
-- connections with hundreds of programs; this answers the next block of many programs for the caller
-- in one call (block counts come from program_block_counts).
create function public.next_purchasable_blocks(programs uuid[])
returns table (program_id uuid, next_block integer)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, public.next_block_for((select auth.uid()), p.id)
  from unnest(programs) as p(id);
$$;

revoke execute on function public.next_purchasable_blocks(uuid[]) from public, anon;
grant execute on function public.next_purchasable_blocks(uuid[]) to authenticated, service_role;
