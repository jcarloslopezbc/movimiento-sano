-- Sale periods (odd/tasks/e2-sale-periods.md S1-S5): months per period, offers, enrollments that
-- buy a block range, access with a relative drip, the outline of what is not bought, and the next
-- block a purchase starts at.
begin;
create extension if not exists pgtap with schema extensions;
select plan(37);

-- Fixtures (as postgres): one published 12-block program with a routine mapped to blocks 3-4.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000501', 'bimester@test.local'),
  ('00000000-0000-0000-0000-000000000502', 'semester@test.local'),
  ('00000000-0000-0000-0000-000000000503', 'year@test.local'),
  ('00000000-0000-0000-0000-000000000504', 'nobody@test.local'),
  ('00000000-0000-0000-0000-000000000505', 'later@test.local'),
  ('00000000-0000-0000-0000-0000000005c0', 'coach@test.local');
update public.profiles set role = 'coach' where user_id = '00000000-0000-0000-0000-0000000005c0';
insert into public.programs (id, slug, title, kind, duration_weeks, is_published) values
  ('00000000-0000-0000-0000-00000000a501', 'periods-test', 'Periodos', 'annual_guide', 48, true),
  ('00000000-0000-0000-0000-00000000a502', 'periods-draft', 'Borrador', 'annual_guide', 48, false);
insert into public.blocks (id, program_id, position, title, goal_md)
select ('00000000-0000-0000-0000-0000000b05' || lpad(n::text, 2, '0'))::uuid,
       '00000000-0000-0000-0000-00000000a501', n, 'Bloque ' || n, 'Objetivo ' || n
from generate_series(1, 12) as n;
insert into public.workout_templates (id, program_id, environment, level, title, cover_weeks) values
  ('00000000-0000-0000-0000-00000000c501', '00000000-0000-0000-0000-00000000a501', 'gym', 'basic', 'Bimestre 2', 8);
insert into public.block_templates (block_id, workout_template_id, week_offset) values
  ('00000000-0000-0000-0000-0000000b0503', '00000000-0000-0000-0000-00000000c501', 0),
  ('00000000-0000-0000-0000-0000000b0504', '00000000-0000-0000-0000-00000000c501', 4);
-- A second routine on block 9, locked for everyone below; each day has its own video, plus a
-- library video and an exercise demo (shared with any active enrollment).
insert into public.videos (id, provider, provider_id, title) values
  ('00000000-0000-0000-0000-00000000f501', 'bunny', 'periods-open-day', 'Día abierto'),
  ('00000000-0000-0000-0000-00000000f502', 'bunny', 'periods-locked-day', 'Día bloqueado'),
  ('00000000-0000-0000-0000-00000000f503', 'bunny', 'periods-library', 'Biblioteca'),
  ('00000000-0000-0000-0000-00000000f504', 'bunny', 'periods-demo', 'Demo');
insert into public.workout_templates (id, program_id, environment, level, title, cover_weeks) values
  ('00000000-0000-0000-0000-00000000c502', '00000000-0000-0000-0000-00000000a501', 'gym', 'basic', 'Bimestre 5', 4);
insert into public.block_templates (block_id, workout_template_id, week_offset) values
  ('00000000-0000-0000-0000-0000000b0509', '00000000-0000-0000-0000-00000000c502', 0);
insert into public.workout_days (id, workout_template_id, week_from, week_to, day_index, title, video_id) values
  ('00000000-0000-0000-0000-00000000d501', '00000000-0000-0000-0000-00000000c501', 1, 8, 1, 'Pierna', '00000000-0000-0000-0000-00000000f501'),
  ('00000000-0000-0000-0000-00000000d502', '00000000-0000-0000-0000-00000000c502', 1, 4, 1, 'Torso', '00000000-0000-0000-0000-00000000f502');
insert into public.library_items (video_id) values ('00000000-0000-0000-0000-00000000f503');
insert into public.exercises (name, demo_video_id) values ('Periodos demo', '00000000-0000-0000-0000-00000000f504');

-- S1: months per period.
select is((select months_per_period from public.programs where id = '00000000-0000-0000-0000-00000000a501'), 2::smallint,
  'a program sells periods of 2 months by default');
select throws_ok($$update public.programs set months_per_period = 0 where slug = 'periods-test'$$, '23514', null,
  'months per period is at least 1');
select throws_ok($$update public.programs set months_per_period = 13 where slug = 'periods-test'$$, '23514', null,
  'months per period is at most 12');

-- S2: offers.
insert into public.program_offers (program_id, title, periods, price_mxn, access_months, is_active) values
  ('00000000-0000-0000-0000-00000000a501', 'Bimestre', 1, 990, 6, true),
  ('00000000-0000-0000-0000-00000000a501', 'Semestre', 3, 2490, 9, true),
  ('00000000-0000-0000-0000-00000000a501', 'Año', null, 4490, 15, true),
  ('00000000-0000-0000-0000-00000000a501', 'Cuatrimestre', 2, 1790, 6, false),
  ('00000000-0000-0000-0000-00000000a502', 'Año', null, 4490, 15, true);
select throws_ok($$insert into public.program_offers (program_id, title, periods, price_mxn, access_months)
  values ('00000000-0000-0000-0000-00000000a501', 'Otro año', null, 1, 12)$$, '23505', null,
  'a program has one offer per period count, the whole-program offer included');
select throws_ok($$insert into public.program_offers (program_id, title, periods, price_mxn, access_months)
  values ('00000000-0000-0000-0000-00000000a501', 'Gratis', 4, -1, 12)$$, '23514', null, 'a price cannot be negative');
select throws_ok($$insert into public.program_offers (program_id, title, periods, price_mxn, access_months)
  values ('00000000-0000-0000-0000-00000000a501', 'Sin acceso', 4, 1, 0)$$, '23514', null, 'access lasts at least one month');
select throws_ok($$insert into public.program_offers (program_id, title, periods, price_mxn, access_months)
  values ('00000000-0000-0000-0000-00000000a501', 'Cero', 0, 1, 6)$$, '23514', null, 'an offer covers at least one period');

-- Enrollments: a block range (both ends or neither).
select throws_ok($$insert into public.enrollments (user_id, program_id, status, starts_on, source, block_from)
  values ('00000000-0000-0000-0000-000000000504', '00000000-0000-0000-0000-00000000a501', 'active', current_date, 'manual', 1)$$,
  '23514', null, 'a block range has both ends');
select throws_ok($$insert into public.enrollments (user_id, program_id, status, starts_on, source, block_from, block_to)
  values ('00000000-0000-0000-0000-000000000504', '00000000-0000-0000-0000-00000000a501', 'active', current_date, 'manual', 5, 4)$$,
  '23514', null, 'a block range cannot end before it starts');
select throws_ok($$insert into public.enrollments (user_id, program_id, status, starts_on, source, block_from, block_to)
  values ('00000000-0000-0000-0000-000000000504', '00000000-0000-0000-0000-00000000a501', 'active', current_date, 'manual', 0, 1)$$,
  '23514', null, 'a block range starts at block 1');

-- 501 bought the second bimester (blocks 3-4) 30 days ago: the drip counts from her start.
-- 502 bought the first semester (blocks 1-6) today. 503 bought the whole year 30 days ago.
-- 505 bought bimester 1 (refunded) and bimester 2 (expired): the next purchase is block 5.
insert into public.enrollments (user_id, program_id, status, starts_on, ends_on, source, block_from, block_to) values
  ('00000000-0000-0000-0000-000000000501', '00000000-0000-0000-0000-00000000a501', 'active', public.access_today() - 30, public.access_today() + 150, 'manual', 3, 4),
  ('00000000-0000-0000-0000-000000000502', '00000000-0000-0000-0000-00000000a501', 'active', public.access_today(), null, 'manual', 1, 6),
  ('00000000-0000-0000-0000-000000000503', '00000000-0000-0000-0000-00000000a501', 'active', public.access_today() - 30, null, 'manual', null, null),
  ('00000000-0000-0000-0000-000000000505', '00000000-0000-0000-0000-00000000a501', 'refunded', public.access_today() - 200, null, 'manual', 1, 2),
  ('00000000-0000-0000-0000-000000000505', '00000000-0000-0000-0000-00000000a501', 'expired', public.access_today() - 100, null, 'manual', 3, 4);
-- Where they are (odd/tasks/e21-week-by-completion.md S2): 501 and 503 reached the second block of
-- their range; 502 has no stored position (her first bought block, week 1).
insert into public.program_positions (user_id, program_id, block_position, week) values
  ('00000000-0000-0000-0000-000000000501', '00000000-0000-0000-0000-00000000a501', 4, 1),
  ('00000000-0000-0000-0000-000000000503', '00000000-0000-0000-0000-00000000a501', 2, 1);

-- S3: content only of the bought blocks, up to the block she reached in her range.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000501", "role": "authenticated"}';
select results_eq($$select position::int from public.blocks order by position$$, $$values (3), (4)$$,
  'a bimester buyer reads blocks 3-4 once she reached block 4, and no other block');
select is((select count(*)::int from public.weeks w join public.blocks b on b.id = w.block_id where b.position not in (3, 4)), 0,
  'she reads no week of a block she did not buy');
select is((select count(*)::int from public.workout_days where id = '00000000-0000-0000-0000-00000000d501'), 1,
  'the bimester routine day is readable through its bought blocks');
select results_eq(
  $$select period, block_position, block_title, purchased, unlocked from public.program_outline('00000000-0000-0000-0000-00000000a501') where block_position <= 6 order by block_position$$,
  $$values (1, 1, 'Bloque 1', false, false), (1, 2, 'Bloque 2', false, false), (2, 3, 'Bloque 3', true, true),
           (2, 4, 'Bloque 4', true, true), (3, 5, 'Bloque 5', false, false), (3, 6, 'Bloque 6', false, false)$$,
  'the outline lists every block with its period, title, and whether she bought and unlocked it');
select is((select count(*)::int from public.program_outline('00000000-0000-0000-0000-00000000a501')), 12,
  'the outline covers the 12 blocks');
select is(public.next_purchasable_block('00000000-0000-0000-0000-00000000a501'), 5,
  'her next purchase starts at block 5');
select results_eq(
  $$select title, periods, price_mxn, access_months from public.program_offers
    where program_id in ('00000000-0000-0000-0000-00000000a501', '00000000-0000-0000-0000-00000000a502') order by price_mxn$$,
  $$values ('Bimestre'::text, 1::smallint, 990.00::numeric(10,2), 6::smallint), ('Semestre', 3::smallint, 2490.00, 9::smallint), ('Año', null::smallint, 4490.00, 15::smallint)$$,
  'students read the active offers of published programs only');
select results_eq(
  $$select provider_id from public.videos where provider_id like 'periods-%' order by provider_id$$,
  $$values ('periods-demo'), ('periods-library'), ('periods-open-day')$$,
  'she reads the videos of her unlocked days, exercise demos and the library, never a locked day''s video');
select results_eq($$select title from public.workout_templates order by title$$, $$values ('Bimestre 2')$$,
  'she reads only the routines her unlocked blocks use');
with changed as (update public.program_offers set price_mxn = 1 returning 1)
select is(count(*)::int, 0, 'a student cannot change an offer') from changed;
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000502", "role": "authenticated"}';
select results_eq($$select position::int from public.blocks order by position$$, $$values (1)$$,
  'a semester buyer who has not advanced reads only block 1');
select is(public.next_purchasable_block('00000000-0000-0000-0000-00000000a501'), 7, 'after the first semester the next purchase starts at block 7');
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000503", "role": "authenticated"}';
select results_eq($$select position::int from public.blocks order by position$$, $$values (1), (2)$$,
  'a whole-year buyer on block 2 reads blocks 1-2');
select is(public.next_purchasable_block('00000000-0000-0000-0000-00000000a501'), null::integer, 'nothing is left to buy after the whole year');
select is((select count(*)::int from public.workout_templates), 0,
  'a whole-year buyer on block 2 reads no routine of a block still locked');
select is((select count(*)::int from public.videos where provider_id = 'periods-locked-day'), 0,
  'nor the video of a locked day');
select is((select bool_and(purchased) from public.program_outline('00000000-0000-0000-0000-00000000a501')), true,
  'the outline marks every block as bought for the whole year');
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000505", "role": "authenticated"}';
select is(public.next_purchasable_block('00000000-0000-0000-0000-00000000a501'), 5,
  'an expired purchase counts and a refunded one does not: the next purchase starts at block 5');
select is((select count(*)::int from public.program_outline('00000000-0000-0000-0000-00000000a501')), 0,
  'without an active enrollment there is no outline');
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000504", "role": "authenticated"}';
select is(public.next_purchasable_block('00000000-0000-0000-0000-00000000a501'), 1, 'a first purchase starts at block 1');
select is((select count(*)::int from public.program_offers
  where program_id in ('00000000-0000-0000-0000-00000000a501', '00000000-0000-0000-0000-00000000a502')), 3, 'any signed-in user sees the offers of published programs');
select is((select count(*)::int from public.blocks), 0, 'without an enrollment no block is readable');
select is((select count(*)::int from public.videos), 0, 'without an enrollment no video is readable');
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000005c0", "role": "authenticated"}';
select lives_ok($$update public.program_offers set price_mxn = 1090 where title = 'Bimestre' and program_id = '00000000-0000-0000-0000-00000000a501'$$,
  'staff change an offer');
select is((select count(*)::int from public.program_offers where program_id in ('00000000-0000-0000-0000-00000000a501', '00000000-0000-0000-0000-00000000a502')), 5,
  'staff read every offer, inactive and unpublished included');
reset role;

set local role anon;
select throws_ok($$select count(*) from public.program_offers$$, '42501', null, 'anon cannot read offers');
select throws_ok($$select public.next_purchasable_block('00000000-0000-0000-0000-00000000a501')$$, '42501', null,
  'anon cannot call next_purchasable_block');
reset role;

select * from finish();
rollback;
