-- Order of the exercises of a routine day in the CMS (docs/technical-spec.md §7;
-- odd/tasks/e2-content.md S5, T3b-2). A new exercise, or one moved to another day, goes last in
-- its day; drag-and-drop renumbers a day 1..n with set_day_exercise_order (the unique
-- (workout_day_id, position) is checked at commit, so one statement can swap positions). Both take
-- a transaction lock per day, so concurrent inserts and reorders of the same day wait for each
-- other instead of colliding on a position.

create function public.day_exercises_place_last()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.workout_day_id = old.workout_day_id then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtext('public.day_exercises'), hashtext(new.workout_day_id::text));
  new.position := coalesce(
    (select max(e.position) from public.day_exercises e where e.workout_day_id = new.workout_day_id and e.id <> new.id), 0) + 1;
  return new;
end;
$$;

revoke execute on function public.day_exercises_place_last() from public, anon, authenticated;

create trigger day_exercises_place_last
before insert or update of workout_day_id on public.day_exercises
for each row execute function public.day_exercises_place_last();

-- security invoker: RLS still applies; the staff check gives a clear error instead of 0 rows.
create function public.set_day_exercise_order(day uuid, ordered uuid[])
returns void
language plpgsql
set search_path = ''
as $$
begin
  if not public.is_staff() then
    raise exception 'only staff can reorder a day' using errcode = 'insufficient_privilege';
  end if;
  perform pg_advisory_xact_lock(hashtext('public.day_exercises'), hashtext(day::text));
  perform 1 from public.day_exercises e where e.workout_day_id = day for update;
  if coalesce(array_ndims(ordered), 1) <> 1
     or coalesce(cardinality(ordered), 0) <> (select count(*) from public.day_exercises e where e.workout_day_id = day)
     or coalesce(cardinality(ordered), 0) <> (select count(distinct o.item_id) from unnest(ordered) as o(item_id))
     or exists (
       select 1 from unnest(ordered) as o(item_id)
       where not exists (select 1 from public.day_exercises e where e.id = o.item_id and e.workout_day_id = day)
     ) then
    raise exception 'the order must list every exercise of the day exactly once'
      using errcode = 'invalid_parameter_value';
  end if;
  update public.day_exercises e
  set position = o.ordinal
  from unnest(ordered) with ordinality as o(item_id, ordinal)
  where e.id = o.item_id and e.position <> o.ordinal;
end;
$$;

revoke execute on function public.set_day_exercise_order(uuid, uuid[]) from public, anon;
grant execute on function public.set_day_exercise_order(uuid, uuid[]) to authenticated;
