-- Library item order per category for the CMS (docs/technical-spec.md §7; odd/tasks/e2-content.md S5, L39).
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000301', 'student@test.local'),
  ('00000000-0000-0000-0000-0000000003c0', 'coach@test.local');
update public.profiles set role = 'coach' where user_id = '00000000-0000-0000-0000-0000000003c0';
-- Positions are per category: start from an empty library (seeded or CMS rows are rolled back with
-- the rest of this transaction).
delete from public.library_items;
insert into public.videos (id, provider, provider_id, title) values
  ('00000000-0000-0000-0000-00000000f301', 'bunny', 'library-order-test', 'Video');

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000003c0", "role": "authenticated"}';
insert into public.library_items (id, video_id, category, position) values
  ('00000000-0000-0000-0000-00000000c301', '00000000-0000-0000-0000-00000000f301', 'mobility', 0),
  ('00000000-0000-0000-0000-00000000c302', '00000000-0000-0000-0000-00000000f301', 'mobility', 0),
  ('00000000-0000-0000-0000-00000000c303', '00000000-0000-0000-0000-00000000f301', 'mobility', 99),
  ('00000000-0000-0000-0000-00000000c3f1', '00000000-0000-0000-0000-00000000f301', 'hypopressive', 0);
select results_eq(
  $$select id::text, position from public.library_items
    where id::text like '00000000-0000-0000-0000-00000000c3%' order by category, position$$,
  $$values ('00000000-0000-0000-0000-00000000c3f1', 1),
           ('00000000-0000-0000-0000-00000000c301', 1),
           ('00000000-0000-0000-0000-00000000c302', 2),
           ('00000000-0000-0000-0000-00000000c303', 3)$$,
  'a new item goes last in its category, whatever position it was given');

update public.library_items set category = 'hypopressive' where id = '00000000-0000-0000-0000-00000000c301';
select is(
  (select position from public.library_items where id = '00000000-0000-0000-0000-00000000c301'), 2,
  'an item moved to another category goes last there');
update public.library_items set when_to_use_md = 'Antes de entrenar' where id = '00000000-0000-0000-0000-00000000c3f1';
select is(
  (select position from public.library_items where id = '00000000-0000-0000-0000-00000000c3f1'), 1,
  'editing an item without changing its category keeps its position');

select lives_ok(
  $$select public.set_library_order('mobility', array[
    '00000000-0000-0000-0000-00000000c303', '00000000-0000-0000-0000-00000000c302']::uuid[])$$,
  'staff reorder the items of a category in one call');
select results_eq(
  $$select id::text from public.library_items where category = 'mobility'
    and id::text like '00000000-0000-0000-0000-00000000c3%' order by position$$,
  $$values ('00000000-0000-0000-0000-00000000c303'), ('00000000-0000-0000-0000-00000000c302')$$,
  'items take positions 1..n in the given order');
select is(
  (select position from public.library_items where id = '00000000-0000-0000-0000-00000000c3f1'), 1,
  'other categories keep their order');
select throws_ok(
  $$select public.set_library_order('mobility', array['00000000-0000-0000-0000-00000000c302']::uuid[])$$,
  '22023', 'the order must list every item of the category exactly once',
  'a partial list is refused');
select throws_ok(
  $$select public.set_library_order('mobility', array[
    '00000000-0000-0000-0000-00000000c302', '00000000-0000-0000-0000-00000000c3f1']::uuid[])$$,
  '22023', 'the order must list every item of the category exactly once',
  'an item of another category is refused');
select throws_ok(
  $$select public.set_library_order('mobility', array[
    '00000000-0000-0000-0000-00000000c302', '00000000-0000-0000-0000-00000000c302']::uuid[])$$,
  '22023', 'the order must list every item of the category exactly once',
  'a repeated item is refused');
select throws_ok(
  $$select public.set_library_order('mobility', null)$$,
  '22023', 'the order must list every item of the category exactly once',
  'a null order is refused');
select throws_ok(
  $$select public.set_library_order('mobility', array[
    null, '00000000-0000-0000-0000-00000000c302']::uuid[])$$,
  '22023', 'the order must list every item of the category exactly once',
  'a null element is refused');
select throws_ok(
  $$select public.set_library_order('mobility', array[[
    '00000000-0000-0000-0000-00000000c303', '00000000-0000-0000-0000-00000000c302']]::uuid[])$$,
  '22023', 'the order must list every item of the category exactly once',
  'a two-dimensional order is refused');
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000301", "role": "authenticated"}';
select throws_ok(
  $$select public.set_library_order('mobility', array[
    '00000000-0000-0000-0000-00000000c302', '00000000-0000-0000-0000-00000000c303']::uuid[])$$,
  '42501', null, 'a student cannot reorder the library');
reset role;

set local role anon;
select throws_ok(
  $$select public.set_library_order('mobility', array[]::uuid[])$$,
  '42501', null, 'anon cannot call set_library_order');
reset role;

select * from finish();
rollback;
