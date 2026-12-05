-- blocks.fatigue_gate: optional per-block weekly-fatigue ceiling for progression (odd/tasks/e6-progression.md S2).
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000e01', 'student@test.local'),
  ('00000000-0000-0000-0000-000000000ec0', 'coach@test.local');
update public.profiles set role = 'coach' where user_id = '00000000-0000-0000-0000-000000000ec0';
insert into public.programs (id, slug, title, kind, duration_weeks, is_published) values
  ('00000000-0000-0000-0000-00000000ea01', 'gate-test', 'Gate', 'core_sano', 8, true);
insert into public.blocks (id, program_id, position, title) values
  ('00000000-0000-0000-0000-00000000eb01', '00000000-0000-0000-0000-00000000ea01', 1, 'One');

select has_column('public', 'blocks', 'fatigue_gate', 'blocks has a fatigue_gate column');
select is(
  (select fatigue_gate from public.blocks where id = '00000000-0000-0000-0000-00000000eb01'),
  null::smallint, 'a block without a gate has no brake (null)');

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000ec0", "role": "authenticated"}';
select lives_ok(
  $$update public.blocks set fatigue_gate = 8 where id = '00000000-0000-0000-0000-00000000eb01'$$,
  'staff set a gate inside 1-10');
select lives_ok(
  $$update public.blocks set fatigue_gate = null where id = '00000000-0000-0000-0000-00000000eb01'$$,
  'staff clear the gate');
select lives_ok(
  $$update public.blocks set fatigue_gate = 1 where id = '00000000-0000-0000-0000-00000000eb01'$$,
  'the lower bound 1 is accepted');
select lives_ok(
  $$update public.blocks set fatigue_gate = 10 where id = '00000000-0000-0000-0000-00000000eb01'$$,
  'the upper bound 10 is accepted');
select throws_ok(
  $$update public.blocks set fatigue_gate = 0 where id = '00000000-0000-0000-0000-00000000eb01'$$,
  '23514', null, 'a gate of 0 is refused');
select throws_ok(
  $$update public.blocks set fatigue_gate = 11 where id = '00000000-0000-0000-0000-00000000eb01'$$,
  '23514', null, 'a gate of 11 is refused');

set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000e01", "role": "authenticated"}';
update public.blocks set fatigue_gate = 3 where id = '00000000-0000-0000-0000-00000000eb01';
reset role;
select is(
  (select fatigue_gate from public.blocks where id = '00000000-0000-0000-0000-00000000eb01'),
  10::smallint, 'a student cannot change the gate (no row updated)');

select * from finish();
rollback;
