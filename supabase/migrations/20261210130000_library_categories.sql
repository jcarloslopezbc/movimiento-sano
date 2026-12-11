-- Coach-managed library categories (odd/tasks/e19-library-categories.md S1-S4).
-- The fixed enum library_category becomes the library_categories table. A library item belongs to
-- one or more categories and an exercise of the catalog to zero or more, each with a position per
-- category. A category with items or exercises cannot be deleted (foreign key restrict).

create table public.library_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> ''),
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index library_categories_name_key on public.library_categories (lower(btrim(name)));

create table public.library_item_categories (
  library_item_id uuid not null references public.library_items (id) on delete cascade,
  category_id uuid not null references public.library_categories (id) on delete restrict,
  position integer not null default 0,
  primary key (library_item_id, category_id)
);
create index on public.library_item_categories (category_id);

create table public.exercise_library_categories (
  exercise_id uuid not null references public.exercises (id) on delete cascade,
  category_id uuid not null references public.library_categories (id) on delete restrict,
  position integer not null default 0,
  primary key (exercise_id, category_id)
);
create index on public.exercise_library_categories (category_id);

create trigger set_updated_at before update on public.library_categories
for each row execute function public.set_updated_at();

-- Backfill: the four current categories, in their old order, and one link per existing item.
insert into public.library_categories (name, position) values
  ('Hipopresivos', 1),
  ('Movilidad articular', 2),
  ('Faja abdominal y suelo pélvico', 3),
  ('Terapéuticos', 4);

insert into public.library_item_categories (library_item_id, category_id, position)
select i.id, c.id,
  row_number() over (partition by i.category order by i.position, i.created_at, i.id)
from public.library_items i
join public.library_categories c on c.name = case i.category::text
  when 'hypopressive' then 'Hipopresivos'
  when 'mobility' then 'Movilidad articular'
  when 'core_girdle' then 'Faja abdominal y suelo pélvico'
  when 'therapeutic' then 'Terapéuticos'
end;

-- Place last: a new category, or a new link, takes the next position (each under a lock, so
-- concurrent inserts and reorders wait for each other instead of sharing a position).
create function public.library_categories_place_last()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtext('public.library_categories'), 0);
  new.position := coalesce((select max(c.position) from public.library_categories c), 0) + 1;
  return new;
end;
$$;

create function public.library_item_categories_place_last()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtext('public.library_item_categories'), hashtext(new.category_id::text));
  new.position := coalesce(
    (select max(l.position) from public.library_item_categories l where l.category_id = new.category_id), 0) + 1;
  return new;
end;
$$;

create function public.exercise_library_categories_place_last()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtext('public.exercise_library_categories'), hashtext(new.category_id::text));
  new.position := coalesce(
    (select max(l.position) from public.exercise_library_categories l where l.category_id = new.category_id), 0) + 1;
  return new;
end;
$$;

revoke execute on function public.library_categories_place_last() from public, anon, authenticated;
revoke execute on function public.library_item_categories_place_last() from public, anon, authenticated;
revoke execute on function public.exercise_library_categories_place_last() from public, anon, authenticated;

create trigger library_categories_place_last before insert on public.library_categories
for each row execute function public.library_categories_place_last();
create trigger library_item_categories_place_last before insert on public.library_item_categories
for each row execute function public.library_item_categories_place_last();
create trigger exercise_library_categories_place_last before insert on public.exercise_library_categories
for each row execute function public.exercise_library_categories_place_last();

-- Privileges and RLS, as library_items: staff manage, students with an active enrollment read.
do $$
declare
  t text;
begin
  foreach t in array array['library_categories', 'library_item_categories', 'exercise_library_categories']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format(
      'create policy "%s: staff manage" on public.%I for all to authenticated using ((select public.is_staff())) with check ((select public.is_staff()))',
      t, t);
    execute format(
      'create policy "%s: students with an active enrollment read" on public.%I for select to authenticated using ((select public.has_active_enrollment(null)))',
      t, t);
  end loop;
end;
$$;

-- Old model retired in two steps, so the app still running during a deploy keeps working: here
-- the old column stops being required (new code no longer writes it) and the old ordering trigger
-- goes; library_items.category, library_items.position and the enum are dropped by a later
-- migration, once this code is live. The old RPC goes now: set_library_order(uuid, uuid[]) below
-- reuses its name and PostgREST cannot choose between overloads with the same argument names.
drop trigger library_items_place_last on public.library_items;
drop function public.library_items_place_last();
drop function public.set_library_order(public.library_category, uuid[]);
alter table public.library_items alter column category drop not null;
comment on column public.library_items.category is 'Deprecated: replaced by library_item_categories; dropped in a later migration.';
comment on column public.library_items.position is 'Deprecated: replaced by library_item_categories.position; dropped in a later migration.';

-- Ordering RPCs. security invoker: RLS still applies; the staff check gives a clear error
-- instead of 0 rows. Each requires every row exactly once and renumbers 1..n.
create function public.set_library_category_order(ordered uuid[])
returns void
language plpgsql
set search_path = ''
as $$
begin
  if not public.is_staff() then
    raise exception 'only staff can reorder the library' using errcode = 'insufficient_privilege';
  end if;
  perform pg_advisory_xact_lock(hashtext('public.library_categories'), 0);
  perform 1 from public.library_categories c for update;
  if coalesce(array_ndims(ordered), 1) <> 1
     or coalesce(cardinality(ordered), 0) <> (select count(*) from public.library_categories)
     or coalesce(cardinality(ordered), 0) <> (select count(distinct o.category_id) from unnest(ordered) as o(category_id))
     or exists (
       select 1 from unnest(ordered) as o(category_id)
       where not exists (select 1 from public.library_categories c where c.id = o.category_id)
     ) then
    raise exception 'the order must list every category exactly once'
      using errcode = 'invalid_parameter_value';
  end if;
  update public.library_categories c
  set position = o.ordinal
  from unnest(ordered) with ordinality as o(category_id, ordinal)
  where c.id = o.category_id and c.position <> o.ordinal;
end;
$$;

create function public.set_library_order(category uuid, ordered uuid[])
returns void
language plpgsql
set search_path = ''
as $$
begin
  if not public.is_staff() then
    raise exception 'only staff can reorder the library' using errcode = 'insufficient_privilege';
  end if;
  perform pg_advisory_xact_lock(hashtext('public.library_item_categories'), hashtext(category::text));
  perform 1 from public.library_item_categories l where l.category_id = set_library_order.category for update;
  if coalesce(array_ndims(ordered), 1) <> 1
     or coalesce(cardinality(ordered), 0)
        <> (select count(*) from public.library_item_categories l where l.category_id = set_library_order.category)
     or coalesce(cardinality(ordered), 0) <> (select count(distinct o.item_id) from unnest(ordered) as o(item_id))
     or exists (
       select 1 from unnest(ordered) as o(item_id)
       where not exists (
         select 1 from public.library_item_categories l
         where l.library_item_id = o.item_id and l.category_id = set_library_order.category)
     ) then
    raise exception 'the order must list every item of the category exactly once'
      using errcode = 'invalid_parameter_value';
  end if;
  update public.library_item_categories l
  set position = o.ordinal
  from unnest(ordered) with ordinality as o(item_id, ordinal)
  where l.category_id = set_library_order.category and l.library_item_id = o.item_id and l.position <> o.ordinal;
end;
$$;

create function public.set_library_exercise_order(category uuid, ordered uuid[])
returns void
language plpgsql
set search_path = ''
as $$
begin
  if not public.is_staff() then
    raise exception 'only staff can reorder the library' using errcode = 'insufficient_privilege';
  end if;
  perform pg_advisory_xact_lock(hashtext('public.exercise_library_categories'), hashtext(category::text));
  perform 1 from public.exercise_library_categories l where l.category_id = set_library_exercise_order.category for update;
  if coalesce(array_ndims(ordered), 1) <> 1
     or coalesce(cardinality(ordered), 0)
        <> (select count(*) from public.exercise_library_categories l where l.category_id = set_library_exercise_order.category)
     or coalesce(cardinality(ordered), 0) <> (select count(distinct o.exercise_id) from unnest(ordered) as o(exercise_id))
     or exists (
       select 1 from unnest(ordered) as o(exercise_id)
       where not exists (
         select 1 from public.exercise_library_categories l
         where l.exercise_id = o.exercise_id and l.category_id = set_library_exercise_order.category)
     ) then
    raise exception 'the order must list every exercise of the category exactly once'
      using errcode = 'invalid_parameter_value';
  end if;
  update public.exercise_library_categories l
  set position = o.ordinal
  from unnest(ordered) with ordinality as o(exercise_id, ordinal)
  where l.category_id = set_library_exercise_order.category and l.exercise_id = o.exercise_id and l.position <> o.ordinal;
end;
$$;

revoke execute on function public.set_library_category_order(uuid[]) from public, anon;
revoke execute on function public.set_library_order(uuid, uuid[]) from public, anon;
revoke execute on function public.set_library_exercise_order(uuid, uuid[]) from public, anon;
grant execute on function public.set_library_category_order(uuid[]) to authenticated;
grant execute on function public.set_library_order(uuid, uuid[]) to authenticated;
grant execute on function public.set_library_exercise_order(uuid, uuid[]) to authenticated;
