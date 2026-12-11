-- Coach-managed library categories and their order (docs/technical-spec.md §7;
-- odd/tasks/e19-library-categories.md S1-S4): place last, ordering RPCs, delete restrict, RLS.
begin;
create extension if not exists pgtap with schema extensions;
select plan(37);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000301', 'student@test.local'),
  ('00000000-0000-0000-0000-0000000003c0', 'coach@test.local');
update public.profiles set role = 'coach' where user_id = '00000000-0000-0000-0000-0000000003c0';
insert into public.programs (id, slug, title, kind, duration_weeks, is_published) values
  ('00000000-0000-0000-0000-00000000a301', 'library-test', 'Biblioteca', 'annual_guide', 48, true);
insert into public.enrollments (user_id, program_id, status, starts_on, ends_on, source) values
  ('00000000-0000-0000-0000-000000000301', '00000000-0000-0000-0000-00000000a301', 'active',
   (now() at time zone 'America/Mexico_City')::date, null, 'manual');
-- Positions are per category: start from an empty library (seeded or CMS rows are rolled back with
-- the rest of this transaction).
delete from public.library_items;
delete from public.exercise_library_categories;
insert into public.videos (id, provider, provider_id, title) values
  ('00000000-0000-0000-0000-00000000f301', 'bunny', 'library-order-test', 'Video');
insert into public.exercises (id, name) values
  ('00000000-0000-0000-0000-00000000e301', 'Ejercicio 1'),
  ('00000000-0000-0000-0000-00000000e302', 'Ejercicio 2');

-- S1: the four former categories migrate as rows, in their old order.
select results_eq(
  $$select name from public.library_categories
    where name in ('Hipopresivos', 'Movilidad articular', 'Faja abdominal y suelo pélvico', 'Terapéuticos')
    order by position$$,
  $$values ('Hipopresivos'), ('Movilidad articular'), ('Faja abdominal y suelo pélvico'), ('Terapéuticos')$$,
  'the four former categories exist with their names, in order');
select hasnt_column('public', 'library_items', 'category',
  'the old category column is gone: library_item_categories replaces it');
select hasnt_column('public', 'library_items', 'position',
  'the old position column is gone: library_item_categories.position replaces it');
select hasnt_type('public', 'library_category', 'the old fixed category enum is gone');
select hasnt_function('public', 'set_library_order', array['library_category', 'uuid[]'],
  'the old ordering RPC is gone, so the new one is the only set_library_order');

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000003c0", "role": "authenticated"}';

-- S1: staff create categories; a new one goes last whatever position it was given.
insert into public.library_categories (id, name, position) values
  ('00000000-0000-0000-0000-00000000ca01', 'Fuerza A', 0),
  ('00000000-0000-0000-0000-00000000ca02', 'Fuerza B', 99),
  ('00000000-0000-0000-0000-00000000ca03', 'Vacía', 0);
select results_eq(
  $$select id::text from public.library_categories where name in ('Fuerza A', 'Fuerza B', 'Vacía') order by position$$,
  $$values ('00000000-0000-0000-0000-00000000ca01'), ('00000000-0000-0000-0000-00000000ca02'), ('00000000-0000-0000-0000-00000000ca03')$$,
  'a new category goes last');
select is(
  (select position from public.library_categories where id = '00000000-0000-0000-0000-00000000ca01'),
  (select max(position) - 2 from public.library_categories), 'new categories take consecutive positions after the existing ones');
select throws_ok(
  $$insert into public.library_categories (name) values ('  fuerza a ')$$,
  '23505', null, 'category names are unique ignoring case and surrounding spaces');
update public.library_categories set name = 'Fuerza A2' where id = '00000000-0000-0000-0000-00000000ca01';
select is((select name from public.library_categories where id = '00000000-0000-0000-0000-00000000ca01'), 'Fuerza A2',
  'a category is renamed');
update public.library_categories set name = 'Fuerza A' where id = '00000000-0000-0000-0000-00000000ca01';

-- S3: an item in several categories, last in each.
insert into public.library_items (id, video_id) values
  ('00000000-0000-0000-0000-00000000c301', '00000000-0000-0000-0000-00000000f301'),
  ('00000000-0000-0000-0000-00000000c302', '00000000-0000-0000-0000-00000000f301'),
  ('00000000-0000-0000-0000-00000000c303', '00000000-0000-0000-0000-00000000f301');
insert into public.library_item_categories (library_item_id, category_id, position) values
  ('00000000-0000-0000-0000-00000000c301', '00000000-0000-0000-0000-00000000ca01', 0),
  ('00000000-0000-0000-0000-00000000c302', '00000000-0000-0000-0000-00000000ca01', 0),
  ('00000000-0000-0000-0000-00000000c303', '00000000-0000-0000-0000-00000000ca01', 99),
  ('00000000-0000-0000-0000-00000000c302', '00000000-0000-0000-0000-00000000ca02', 0);
select results_eq(
  $$select library_item_id::text, position from public.library_item_categories
    where category_id = '00000000-0000-0000-0000-00000000ca01' order by position$$,
  $$values ('00000000-0000-0000-0000-00000000c301', 1), ('00000000-0000-0000-0000-00000000c302', 2), ('00000000-0000-0000-0000-00000000c303', 3)$$,
  'a new link goes last in its category, whatever position it was given');
select is(
  (select position from public.library_item_categories
   where library_item_id = '00000000-0000-0000-0000-00000000c302' and category_id = '00000000-0000-0000-0000-00000000ca02'),
  1, 'the same item is first in a second category: positions are per category');
select throws_ok(
  $$insert into public.library_item_categories (library_item_id, category_id)
    values ('00000000-0000-0000-0000-00000000c301', '00000000-0000-0000-0000-00000000ca01')$$,
  '23505', null, 'an item is linked to a category only once');

-- S4: an exercise in several categories, last in each.
insert into public.exercise_library_categories (exercise_id, category_id, position) values
  ('00000000-0000-0000-0000-00000000e301', '00000000-0000-0000-0000-00000000ca01', 50),
  ('00000000-0000-0000-0000-00000000e302', '00000000-0000-0000-0000-00000000ca01', 50),
  ('00000000-0000-0000-0000-00000000e302', '00000000-0000-0000-0000-00000000ca02', 50);
select results_eq(
  $$select exercise_id::text, position from public.exercise_library_categories
    where category_id = '00000000-0000-0000-0000-00000000ca01' order by position$$,
  $$values ('00000000-0000-0000-0000-00000000e301', 1), ('00000000-0000-0000-0000-00000000e302', 2)$$,
  'a new exercise link goes last in its category');

-- Order of the categories.
select lives_ok(
  $$select public.set_library_category_order(
      (select array_agg(id order by (id = '00000000-0000-0000-0000-00000000ca02') desc, position)
       from public.library_categories))$$,
  'staff reorder the categories in one call');
select is(
  (select position from public.library_categories where id = '00000000-0000-0000-0000-00000000ca02'), 1,
  'the category moved first takes position 1');
select is((select max(position)::int from public.library_categories), (select count(*)::int from public.library_categories),
  'positions run 1..n');
select throws_ok(
  $$select public.set_library_category_order(array['00000000-0000-0000-0000-00000000ca01']::uuid[])$$,
  '22023', 'the order must list every category exactly once', 'a missing category is refused');
select throws_ok(
  $$select public.set_library_category_order(
      (select array_agg(id) from public.library_categories) || array['00000000-0000-0000-0000-0000000000ff']::uuid[])$$,
  '22023', 'the order must list every category exactly once', 'an unknown category is refused');

-- Order of the items of a category.
select lives_ok(
  $$select public.set_library_order('00000000-0000-0000-0000-00000000ca01', array[
    '00000000-0000-0000-0000-00000000c303', '00000000-0000-0000-0000-00000000c301', '00000000-0000-0000-0000-00000000c302']::uuid[])$$,
  'staff reorder the items of a category in one call');
select results_eq(
  $$select library_item_id::text from public.library_item_categories
    where category_id = '00000000-0000-0000-0000-00000000ca01' order by position$$,
  $$values ('00000000-0000-0000-0000-00000000c303'), ('00000000-0000-0000-0000-00000000c301'), ('00000000-0000-0000-0000-00000000c302')$$,
  'items take positions 1..n in the given order');
select is(
  (select position from public.library_item_categories
   where library_item_id = '00000000-0000-0000-0000-00000000c302' and category_id = '00000000-0000-0000-0000-00000000ca02'),
  1, 'other categories keep their order');
select throws_ok(
  $$select public.set_library_order('00000000-0000-0000-0000-00000000ca01', array['00000000-0000-0000-0000-00000000c302']::uuid[])$$,
  '22023', 'the order must list every item of the category exactly once', 'a partial item list is refused');
select throws_ok(
  $$select public.set_library_order('00000000-0000-0000-0000-00000000ca02', array[
    '00000000-0000-0000-0000-00000000c302', '00000000-0000-0000-0000-00000000c301']::uuid[])$$,
  '22023', 'the order must list every item of the category exactly once', 'an item that is not in the category is refused');
select throws_ok(
  $$select public.set_library_order('00000000-0000-0000-0000-00000000ca01', null)$$,
  '22023', 'the order must list every item of the category exactly once', 'a null order is refused');

-- Order of the exercises of a category.
select lives_ok(
  $$select public.set_library_exercise_order('00000000-0000-0000-0000-00000000ca01', array[
    '00000000-0000-0000-0000-00000000e302', '00000000-0000-0000-0000-00000000e301']::uuid[])$$,
  'staff reorder the exercises of a category in one call');
select results_eq(
  $$select exercise_id::text from public.exercise_library_categories
    where category_id = '00000000-0000-0000-0000-00000000ca01' order by position$$,
  $$values ('00000000-0000-0000-0000-00000000e302'), ('00000000-0000-0000-0000-00000000e301')$$,
  'exercises take positions 1..n in the given order');
select throws_ok(
  $$select public.set_library_exercise_order('00000000-0000-0000-0000-00000000ca01', array['00000000-0000-0000-0000-00000000e301']::uuid[])$$,
  '22023', 'the order must list every exercise of the category exactly once', 'a partial exercise list is refused');
select throws_ok(
  $$select public.set_library_exercise_order('00000000-0000-0000-0000-00000000ca01', array[
    '00000000-0000-0000-0000-00000000e301', '00000000-0000-0000-0000-00000000e302', '00000000-0000-0000-0000-00000000e302']::uuid[])$$,
  '22023', 'the order must list every exercise of the category exactly once', 'a repeated exercise is refused');

-- S2: delete is refused while the category has content.
select throws_ok(
  $$delete from public.library_categories where id = '00000000-0000-0000-0000-00000000ca01'$$,
  '23503', null, 'a category with items or exercises cannot be deleted');
delete from public.library_item_categories where category_id = '00000000-0000-0000-0000-00000000ca01';
select throws_ok(
  $$delete from public.library_categories where id = '00000000-0000-0000-0000-00000000ca01'$$,
  '23503', null, 'a category with only exercises cannot be deleted');
select lives_ok(
  $$delete from public.library_categories where id = '00000000-0000-0000-0000-00000000ca03'$$,
  'an empty category is deleted');
delete from public.library_items where id = '00000000-0000-0000-0000-00000000c302';
select is(
  (select count(*)::int from public.library_item_categories where library_item_id = '00000000-0000-0000-0000-00000000c302'),
  0, 'deleting an item removes its links');
insert into public.library_item_categories (library_item_id, category_id)
  values ('00000000-0000-0000-0000-00000000c301', '00000000-0000-0000-0000-00000000ca02');
reset role;

-- Students read categories and links, never write them or reorder.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000301", "role": "authenticated"}';
select cmp_ok((select count(*)::int from public.library_categories), '>=', 5, 'a student reads the categories');
select is((select count(*)::int from public.exercise_library_categories), 3, 'a student reads the exercise links');
select is((select count(*)::int from public.library_item_categories), 1, 'a student reads the item links');
select throws_ok(
  $$select public.set_library_category_order((select array_agg(id) from public.library_categories))$$,
  '42501', null, 'a student cannot reorder the categories');
reset role;

set local role anon;
select throws_ok(
  $$select public.set_library_order('00000000-0000-0000-0000-00000000ca01', array[]::uuid[])$$,
  '42501', null, 'anon cannot call set_library_order');
reset role;

select * from finish();
rollback;
