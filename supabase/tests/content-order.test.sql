-- Block reordering for the CMS (docs/technical-spec.md §7 drag-and-drop; odd/tasks/e2-content.md S5).
begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000201', 'student@test.local'),
  ('00000000-0000-0000-0000-0000000002c0', 'coach@test.local');
update public.profiles set role = 'coach' where user_id = '00000000-0000-0000-0000-0000000002c0';
insert into public.programs (id, slug, title, kind, duration_weeks, is_published) values
  ('00000000-0000-0000-0000-00000000a201', 'order-test', 'Order', 'core_sano', 8, true),
  ('00000000-0000-0000-0000-00000000a202', 'other-test', 'Other', 'core_sano', 8, true);
insert into public.blocks (id, program_id, position, title) values
  ('00000000-0000-0000-0000-00000000b201', '00000000-0000-0000-0000-00000000a201', 1, 'One'),
  ('00000000-0000-0000-0000-00000000b202', '00000000-0000-0000-0000-00000000a201', 2, 'Two'),
  ('00000000-0000-0000-0000-00000000b203', '00000000-0000-0000-0000-00000000a201', 3, 'Three'),
  ('00000000-0000-0000-0000-00000000b2f1', '00000000-0000-0000-0000-00000000a202', 1, 'Foreign');

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000002c0", "role": "authenticated"}';
select lives_ok(
  $$select public.set_block_order('00000000-0000-0000-0000-00000000a201', array[
    '00000000-0000-0000-0000-00000000b203', '00000000-0000-0000-0000-00000000b201', '00000000-0000-0000-0000-00000000b202']::uuid[])$$,
  'staff reorder the blocks of a program in one call');
select results_eq(
  $$select title from public.blocks where program_id = '00000000-0000-0000-0000-00000000a201' order by position$$,
  $$values ('Three'), ('One'), ('Two')$$,
  'blocks take positions 1..n in the given order');
select throws_ok(
  $$select public.set_block_order('00000000-0000-0000-0000-00000000a201', array[
    '00000000-0000-0000-0000-00000000b201', '00000000-0000-0000-0000-00000000b202']::uuid[])$$,
  '22023', 'the order must list every block of the program exactly once',
  'a partial list is refused');
select throws_ok(
  $$select public.set_block_order('00000000-0000-0000-0000-00000000a201', array[
    '00000000-0000-0000-0000-00000000b201', '00000000-0000-0000-0000-00000000b202', '00000000-0000-0000-0000-00000000b2f1']::uuid[])$$,
  '22023', 'the order must list every block of the program exactly once',
  'a block of another program is refused');
select throws_ok(
  $$select public.set_block_order('00000000-0000-0000-0000-00000000a201', array[
    '00000000-0000-0000-0000-00000000b201', '00000000-0000-0000-0000-00000000b201', '00000000-0000-0000-0000-00000000b202']::uuid[])$$,
  '22023', 'the order must list every block of the program exactly once',
  'a repeated block is refused');
select throws_ok(
  $$select public.set_block_order('00000000-0000-0000-0000-00000000a201', null)$$,
  '22023', 'the order must list every block of the program exactly once',
  'a null order is refused');
select throws_ok(
  $$select public.set_block_order('00000000-0000-0000-0000-00000000a201', array[
    null, '00000000-0000-0000-0000-00000000b201', '00000000-0000-0000-0000-00000000b202']::uuid[])$$,
  '22023', 'the order must list every block of the program exactly once',
  'a null element is refused');
select throws_ok(
  $$select public.set_block_order('00000000-0000-0000-0000-00000000a201', array[[
    '00000000-0000-0000-0000-00000000b201', '00000000-0000-0000-0000-00000000b202', '00000000-0000-0000-0000-00000000b203']]::uuid[])$$,
  '22023', 'the order must list every block of the program exactly once',
  'a two-dimensional order is refused');
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000201", "role": "authenticated"}';
select throws_ok(
  $$select public.set_block_order('00000000-0000-0000-0000-00000000a201', array[
    '00000000-0000-0000-0000-00000000b201', '00000000-0000-0000-0000-00000000b202', '00000000-0000-0000-0000-00000000b203']::uuid[])$$,
  '42501', null, 'a student cannot reorder blocks');
reset role;

set local role anon;
select throws_ok(
  $$select public.set_block_order('00000000-0000-0000-0000-00000000a201', array[]::uuid[])$$,
  '42501', null, 'anon cannot call set_block_order');
reset role;

select * from finish();
rollback;
