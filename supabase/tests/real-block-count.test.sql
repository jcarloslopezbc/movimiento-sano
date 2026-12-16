-- Real block count (odd/tasks/e17-real-block-count.md S2-S4, S6): a program is as long as the
-- blocks it has. Grants, next purchase, unlocks, the outline and the position use that count; no
-- table check or offer trigger caps a program at 12 blocks.
begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

-- Fixtures (as postgres): a 2-block program, a 14-block program, a program without blocks.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000001701', 'full@test.local'),
  ('00000000-0000-0000-0000-000000001702', 'step@test.local'),
  ('00000000-0000-0000-0000-000000001703', 'null@test.local'),
  ('00000000-0000-0000-0000-000000001704', 'long@test.local'),
  ('00000000-0000-0000-0000-000000001705', 'period@test.local');
insert into public.programs (id, slug, title, kind, duration_weeks, is_published, months_per_period) values
  ('00000000-0000-0000-0000-00000000a171', 'real-count-two', 'Dos', 'annual_guide', 8, true, 1),
  ('00000000-0000-0000-0000-00000000a172', 'real-count-long', 'Largo', 'annual_guide', 56, true, 2),
  ('00000000-0000-0000-0000-00000000a173', 'real-count-empty', 'Vacío', 'annual_guide', 4, true, 2);
insert into public.blocks (id, program_id, position, title)
select ('00000000-0000-0000-0000-00000000b1' || lpad(n::text, 2, '0'))::uuid, '00000000-0000-0000-0000-00000000a171', n, 'Dos ' || n
from generate_series(1, 2) as n;
insert into public.blocks (program_id, position, title)
select '00000000-0000-0000-0000-00000000a172', n, 'Largo ' || n from generate_series(1, 14) as n;
insert into public.program_offers (id, program_id, title, periods, price_mxn, access_months) values
  ('00000000-0000-0000-0000-00000000e171', '00000000-0000-0000-0000-00000000a171', 'Programa', null, 100, 3),
  ('00000000-0000-0000-0000-00000000e172', '00000000-0000-0000-0000-00000000a171', 'Uno', 1, 50, 3),
  ('00000000-0000-0000-0000-00000000e173', '00000000-0000-0000-0000-00000000a171', 'Tres', 3, 100, 3),
  ('00000000-0000-0000-0000-00000000e174', '00000000-0000-0000-0000-00000000a172', 'Programa largo', null, 100, 3),
  ('00000000-0000-0000-0000-00000000e175', '00000000-0000-0000-0000-00000000a172', 'Siete bimestres', 7, 100, 3);

-- The block count of a program.
select is(public.program_block_count('00000000-0000-0000-0000-00000000a171'), 2, 'a 2-block program has 2 blocks');
select is(public.program_block_count('00000000-0000-0000-0000-00000000a172'), 14, 'a 14-block program has 14 blocks');
select is(public.program_block_count('00000000-0000-0000-0000-00000000a173'), 0, 'a program without blocks has 0');

-- S2: the whole-program offer grants blocks 1..N, stored as the whole program (null/null).
set local role service_role;
select is((select status::text from public.record_checkout('cs_rc_full', '00000000-0000-0000-0000-000000001701', '00000000-0000-0000-0000-00000000e171', 100, true)),
  'paid', 'the whole-program offer of a 2-block program is paid');
select results_eq(
  $$select block_from, block_to from public.enrollments where user_id = '00000000-0000-0000-0000-000000001701'$$,
  $$values (null::smallint, null::smallint)$$,
  'it grants the whole program, stored as null/null');
select is(public.next_block_for('00000000-0000-0000-0000-000000001701', '00000000-0000-0000-0000-00000000a171'), null::integer,
  'nothing is left to buy afterwards');

-- S2: a period offer that sells more than is left stops at N.
select is((select status::text from public.record_checkout('cs_rc_period', '00000000-0000-0000-0000-000000001705', '00000000-0000-0000-0000-00000000e173', 100, true)),
  'paid', 'three periods of 1 month on a 2-block program are paid');
select results_eq(
  $$select block_from, block_to from public.enrollments where user_id = '00000000-0000-0000-0000-000000001705'$$,
  $$values (null::smallint, null::smallint)$$,
  'from block 1 it stops at block 2 and is stored as the whole program');

select is((select status::text from public.record_checkout('cs_rc_step1', '00000000-0000-0000-0000-000000001702', '00000000-0000-0000-0000-00000000e172', 50, true)),
  'paid', 'one period is paid');
select is(public.next_block_for('00000000-0000-0000-0000-000000001702', '00000000-0000-0000-0000-00000000a171'), 2, 'the next block is 2');
select is((select status::text from public.record_checkout('cs_rc_step2', '00000000-0000-0000-0000-000000001702', '00000000-0000-0000-0000-00000000e173', 100, true)),
  'paid', 'three periods from block 2 are paid');
select results_eq(
  $$select block_from::int, block_to::int from public.enrollments where user_id = '00000000-0000-0000-0000-000000001702' order by block_from$$,
  $$values (1, 1), (2, 2)$$,
  'the second purchase stops at block 2');
select is(public.next_block_for('00000000-0000-0000-0000-000000001702', '00000000-0000-0000-0000-00000000a171'), null::integer,
  'once block N is bought nothing more is purchasable');
select is(public.next_block_for('00000000-0000-0000-0000-000000001703', '00000000-0000-0000-0000-00000000a173'), null::integer,
  'a program without blocks has nothing to buy');

-- S4: a 14-block program sells and grants all its blocks.
select is((select status::text from public.record_checkout('cs_rc_long', '00000000-0000-0000-0000-000000001704', '00000000-0000-0000-0000-00000000e174', 100, true)),
  'paid', 'the whole-program offer of a 14-block program is paid');
select results_eq(
  $$select block_from, block_to from public.enrollments where user_id = '00000000-0000-0000-0000-000000001704'$$,
  $$values (null::smallint, null::smallint)$$,
  'it grants 14 blocks, stored as null/null');
reset role;

-- S3: a whole-program enrollment never goes past the program's last block.
insert into public.enrollments (user_id, program_id, status, starts_on, source) values
  ('00000000-0000-0000-0000-000000001703', '00000000-0000-0000-0000-00000000a171', 'active', public.access_today() - 1000, 'manual');
-- A stored position past the program's blocks (odd/tasks/e21-week-by-completion.md S2).
insert into public.program_positions (user_id, program_id, block_position, week) values
  ('00000000-0000-0000-0000-000000001703', '00000000-0000-0000-0000-00000000a171', 5, 1);
select is(public.block_unlocked('00000000-0000-0000-0000-000000001703', '00000000-0000-0000-0000-00000000b102'), true,
  'block 2 of a 2-block program is unlocked when her position is past it');
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000001703", "role": "authenticated"}';
select results_eq(
  $$select block_position, purchased, unlocked from public.program_outline('00000000-0000-0000-0000-00000000a171') order by block_position$$,
  $$values (1, true, true), (2, true, true)$$,
  'the outline lists 2 blocks, both bought and unlocked');
reset role;
select results_eq(
  $$select block_position, week from public.enrollment_position(public.access_today() - 1000, 0, null, null, public.access_today(), 2)$$,
  $$values (2, 4)$$, 'the position of a whole 2-block program stays on block 2, week 4');
select results_eq(
  $$select block_position, week from public.enrollment_position(public.access_today() - 1000, 0, null, null, public.access_today(), 14)$$,
  $$values (14, 4)$$, 'the position of a whole 14-block program reaches block 14');

-- S4: no table check or trigger caps a program at 12 blocks.
select lives_ok(
  $$insert into public.blocks (program_id, position, title) values ('00000000-0000-0000-0000-00000000a172', 15, 'Quince')$$,
  'a block can sit at position 15');
select lives_ok(
  $$insert into public.enrollments (user_id, program_id, status, starts_on, source, block_from, block_to)
    values ('00000000-0000-0000-0000-000000001705', '00000000-0000-0000-0000-00000000a172', 'active', current_date, 'manual', 13, 14)$$,
  'an enrollment can end at block 14');
select is((select count(*)::int from pg_constraint
  where conname in ('blocks_position_check', 'enrollments_block_range', 'workout_sessions_block_position_check', 'check_ins_block_position_check')
    and pg_get_constraintdef(oid) like '%12%'), 0, 'no block check mentions 12');
select lives_ok(
  $$insert into public.program_offers (program_id, title, periods, price_mxn, access_months)
    values ('00000000-0000-0000-0000-00000000a172', 'Ocho', 8, 1, 1)$$,
  'an offer of 8 bimesters (16 blocks) is accepted');

select * from finish();
rollback;
