-- The coach dashboard's positions in one call (odd/tasks/e21-week-by-completion.md S2): one
-- `program_position` per (student, program) pair, staff only. One request per student exhausted the
-- connections with hundreds of active students.
create function public.program_positions_of(targets uuid[], programs uuid[])
returns table (user_id uuid, program_id uuid, block_position integer, week integer, enrollment_id uuid)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_staff() then
    raise exception 'only staff read positions in bulk' using errcode = '42501';
  end if;
  if cardinality(coalesce(targets, '{}')) <> cardinality(coalesce(programs, '{}')) then
    raise exception 'students and programs come in pairs' using errcode = '22023';
  end if;
  return query
  select pair.target, pair.program, p.block_position, p.week, p.enrollment_id
  from unnest(coalesce(targets, '{}'), coalesce(programs, '{}')) as pair (target, program)
  cross join lateral public.program_position(pair.target, pair.program) p;
end;
$$;

revoke execute on function public.program_positions_of(uuid[], uuid[]) from public, anon;
grant execute on function public.program_positions_of(uuid[], uuid[]) to authenticated, service_role;
