-- Drag-and-drop ordering of blocks in the CMS (docs/technical-spec.md §7; odd/tasks/e2-content.md S5).
-- One call renumbers every block of a program 1..n in the given order, inside one statement, so
-- the deferred unique (program_id, position) check passes and no title is rewritten.
-- security invoker: RLS still applies; the staff check gives a clear error instead of 0 rows.
create function public.set_block_order(program uuid, ordered uuid[])
returns void
language plpgsql
set search_path = ''
as $$
begin
  if not public.is_staff() then
    raise exception 'only staff can reorder blocks' using errcode = 'insufficient_privilege';
  end if;
  -- Lock the program's existing blocks: a concurrent reorder or delete waits. A concurrent insert
  -- is not blocked, but the deferred unique (program_id, position) still refuses a duplicate.
  perform 1 from public.blocks where program_id = program for update;
  if coalesce(array_ndims(ordered), 1) <> 1
     or coalesce(cardinality(ordered), 0) <> (select count(*) from public.blocks where program_id = program)
     or coalesce(cardinality(ordered), 0) <> (select count(distinct o.block_id) from unnest(ordered) as o(block_id))
     or exists (
       select 1 from unnest(ordered) as o(block_id)
       where not exists (select 1 from public.blocks b where b.id = o.block_id and b.program_id = program)
     ) then
    raise exception 'the order must list every block of the program exactly once'
      using errcode = 'invalid_parameter_value';
  end if;
  update public.blocks b
  set position = o.ordinal
  from unnest(ordered) with ordinality as o(block_id, ordinal)
  where b.id = o.block_id and b.position <> o.ordinal;
end;
$$;

revoke execute on function public.set_block_order(uuid, uuid[]) from public, anon;
grant execute on function public.set_block_order(uuid, uuid[]) to authenticated;
