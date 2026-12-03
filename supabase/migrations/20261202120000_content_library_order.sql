-- Library item order in the CMS (docs/technical-spec.md §7; odd/tasks/e2-content.md S5, L39).
-- Items are ordered per category (the library is browsed by category, §1.2). A new item, or one
-- moved to another category, goes last in its category; drag-and-drop renumbers a category 1..n
-- with set_library_order. Both take a transaction lock per category, so concurrent inserts and
-- reorders of the same category wait for each other instead of sharing a position.

create function public.library_items_place_last()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.category = old.category then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtext('public.library_items'), hashtext(new.category::text));
  new.position := coalesce(
    (select max(i.position) from public.library_items i where i.category = new.category and i.id <> new.id), 0) + 1;
  return new;
end;
$$;

revoke execute on function public.library_items_place_last() from public, anon, authenticated;

create trigger library_items_place_last
before insert or update of category on public.library_items
for each row execute function public.library_items_place_last();

-- security invoker: RLS still applies; the staff check gives a clear error instead of 0 rows.
create function public.set_library_order(category public.library_category, ordered uuid[])
returns void
language plpgsql
set search_path = ''
as $$
begin
  if not public.is_staff() then
    raise exception 'only staff can reorder the library' using errcode = 'insufficient_privilege';
  end if;
  perform pg_advisory_xact_lock(hashtext('public.library_items'), hashtext(category::text));
  perform 1 from public.library_items i where i.category = set_library_order.category for update;
  if coalesce(array_ndims(ordered), 1) <> 1
     or coalesce(cardinality(ordered), 0)
        <> (select count(*) from public.library_items i where i.category = set_library_order.category)
     or coalesce(cardinality(ordered), 0) <> (select count(distinct o.item_id) from unnest(ordered) as o(item_id))
     or exists (
       select 1 from unnest(ordered) as o(item_id)
       where not exists (
         select 1 from public.library_items i where i.id = o.item_id and i.category = set_library_order.category)
     ) then
    raise exception 'the order must list every item of the category exactly once'
      using errcode = 'invalid_parameter_value';
  end if;
  update public.library_items i
  set position = o.ordinal
  from unnest(ordered) with ordinality as o(item_id, ordinal)
  where i.id = o.item_id and i.position <> o.ordinal;
end;
$$;

revoke execute on function public.set_library_order(public.library_category, uuid[]) from public, anon;
grant execute on function public.set_library_order(public.library_category, uuid[]) to authenticated;
