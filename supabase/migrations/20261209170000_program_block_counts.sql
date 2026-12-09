-- Block counts of many programs at once (odd/tasks/e18-membership.md L17). The coach dashboard read
-- `program_block_count` once per program in parallel, which exhausts connections with hundreds of
-- programs; this returns every asked program's count (0 without blocks) in one call.
create function public.program_block_counts(programs uuid[])
returns table (program_id uuid, block_count integer)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, coalesce((select max(b.position) from public.blocks b where b.program_id = p.id), 0)::integer
  from unnest(programs) as p(id);
$$;

revoke execute on function public.program_block_counts(uuid[]) from public, anon;
grant execute on function public.program_block_counts(uuid[]) to authenticated, service_role;
