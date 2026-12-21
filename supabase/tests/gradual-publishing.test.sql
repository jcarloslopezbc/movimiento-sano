-- Gradual publishing (odd/tasks/e27-strength-launch.md S6): a student never reads the days,
-- exercises or videos of an unpublished week or of an unpublished routine version; staff read
-- everything; she cannot advance into an unpublished week; the storefront preview omits what is
-- not published and flags unpublished weeks. Everything is published by default.
begin;
create extension if not exists pgtap with schema extensions;
select plan(19);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000002701', 'buyer@test.local'),
  ('00000000-0000-0000-0000-000000002702', 'visitor@test.local'),
  ('00000000-0000-0000-0000-0000000027c0', 'coach@test.local');
update public.profiles set role = 'coach' where user_id = '00000000-0000-0000-0000-0000000027c0';
insert into public.programs (id, slug, title, duration_weeks, is_published) values
  ('00000000-0000-0000-0000-00000000a271', 'gradual', 'Gradual', 4, true);
insert into public.blocks (id, program_id, position, title) values
  ('00000000-0000-0000-0000-00000000b271', '00000000-0000-0000-0000-00000000a271', 1, 'Uno');
insert into public.program_offers (program_id, title, periods, price_mxn, access_months, is_active) values
  ('00000000-0000-0000-0000-00000000a271', 'Bloque', 1, 998, 3, true);
-- Week 1 published, week 2 not, week 3 published by default.
insert into public.weeks (block_id, position, is_published) values
  ('00000000-0000-0000-0000-00000000b271', 1, true),
  ('00000000-0000-0000-0000-00000000b271', 2, false),
  ('00000000-0000-0000-0000-00000000b271', 3, default);
-- Home routine published, gym routine not.
insert into public.workout_templates (id, program_id, environment, level, title, cover_weeks, is_published) values
  ('00000000-0000-0000-0000-00000000c271', '00000000-0000-0000-0000-00000000a271', 'home', null, 'Casa', 4, true),
  ('00000000-0000-0000-0000-00000000c272', '00000000-0000-0000-0000-00000000a271', 'gym', null, 'Gimnasio', 4, false);
insert into public.block_templates (block_id, workout_template_id, week_offset) values
  ('00000000-0000-0000-0000-00000000b271', '00000000-0000-0000-0000-00000000c271', 0),
  ('00000000-0000-0000-0000-00000000b271', '00000000-0000-0000-0000-00000000c272', 0);
insert into public.videos (id, provider, provider_id, title) values
  ('00000000-0000-0000-0000-00000000f271', 'bunny', 'gradual-week1', 'Semana 1'),
  ('00000000-0000-0000-0000-00000000f272', 'bunny', 'gradual-week2', 'Semana 2'),
  ('00000000-0000-0000-0000-00000000f273', 'bunny', 'gradual-gym', 'Gimnasio');
insert into public.workout_days (id, workout_template_id, week_from, week_to, day_index, title, video_id) values
  ('00000000-0000-0000-0000-00000000d271', '00000000-0000-0000-0000-00000000c271', 1, 1, 1, 'Semana uno', '00000000-0000-0000-0000-00000000f271'),
  ('00000000-0000-0000-0000-00000000d272', '00000000-0000-0000-0000-00000000c271', 2, 2, 1, 'Semana dos', '00000000-0000-0000-0000-00000000f272'),
  ('00000000-0000-0000-0000-00000000d273', '00000000-0000-0000-0000-00000000c272', 1, 1, 1, 'Gimnasio uno', '00000000-0000-0000-0000-00000000f273');
insert into public.exercises (id, name) values ('00000000-0000-0000-0000-00000000e271', 'Puente publicado');
insert into public.day_exercises (workout_day_id, position, exercise_id) values
  ('00000000-0000-0000-0000-00000000d271', 1, '00000000-0000-0000-0000-00000000e271'),
  ('00000000-0000-0000-0000-00000000d272', 1, '00000000-0000-0000-0000-00000000e271'),
  ('00000000-0000-0000-0000-00000000d273', 1, '00000000-0000-0000-0000-00000000e271');
insert into public.enrollments (user_id, program_id, status, starts_on, source) values
  ('00000000-0000-0000-0000-000000002701', '00000000-0000-0000-0000-00000000a271', 'active', public.access_today() - 5, 'manual');

select is((select is_published from public.weeks where block_id = '00000000-0000-0000-0000-00000000b271' and position = 3), true,
  'a week is published by default');
select is((select count(*)::integer from public.workout_templates where id = '00000000-0000-0000-0000-00000000c271' and is_published), 1,
  'a routine is published by default except where its row says otherwise');

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000002701", "role": "authenticated"}';

select results_eq($$select title from public.workout_days order by title$$, $$values ('Semana uno')$$,
  'she reads the day of a published week of a published version, not the unpublished week''s nor the unpublished version''s');
select results_eq($$select workout_day_id from public.day_exercises$$, $$values ('00000000-0000-0000-0000-00000000d271'::uuid)$$,
  'she reads the exercises of that day only');
select results_eq($$select title from public.videos where provider_id like 'gradual-%' order by title$$, $$values ('Semana 1')$$,
  'she reads the video of that day only');
select results_eq($$select title from public.workout_templates$$, $$values ('Casa')$$,
  'she does not read an unpublished routine version');
select results_eq($$select position from public.weeks order by position$$, $$values (1::smallint), (3::smallint)$$,
  'she does not read an unpublished week');
select results_eq($$select environment::text from public.block_unpublished_versions('00000000-0000-0000-0000-00000000b271')$$, $$values ('gym')$$,
  'she is told which versions exist but are not published');
select is(public.program_week_published('00000000-0000-0000-0000-00000000a271', 1, 2), false, 'week 2 is not published');
select is(public.program_week_published('00000000-0000-0000-0000-00000000a271', 1, 1), true, 'week 1 is published');

select results_eq($$select block_position, week from public.program_unpublished_weeks('00000000-0000-0000-0000-00000000a271')$$, $$values (1, 2)$$,
  'her progress learns which weeks are not published');

-- Progression: week 1 -> 2 is refused, nothing moves.
select throws_ok(
  $$select * from public.advance_week('00000000-0000-0000-0000-00000000a271', 1, 1, '{}', null)$$,
  'P0001', 'week_not_open:2', 'she cannot advance into an unpublished week');
select is((select count(*)::integer from public.week_advances where user_id = '00000000-0000-0000-0000-000000002701'), 0,
  'a refused advance records nothing');

-- The storefront preview: days of published weeks and versions only; unpublished weeks flagged.
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000002702", "role": "authenticated"}';
select results_eq(
  $$select week_position, day_index, day_title, week_published from public.storefront_program_preview()
      where program_id = '00000000-0000-0000-0000-00000000a271' order by week_position, day_index$$,
  $$values (1, 1, 'Semana uno', true), (2, null::integer, null::text, false)$$,
  'the preview lists published days of published versions and flags week 2 as not published');
select is_empty(
  $$select * from public.storefront_program_preview() where day_title in ('Gimnasio uno', 'Semana dos')$$,
  'the preview never names a day of an unpublished version or week');

-- Staff read everything.
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000027c0", "role": "authenticated"}';
select is((select count(*)::integer from public.workout_days where workout_template_id in
  ('00000000-0000-0000-0000-00000000c271', '00000000-0000-0000-0000-00000000c272')), 3, 'staff read every day, published or not');
select is((select count(*)::integer from public.weeks where block_id = '00000000-0000-0000-0000-00000000b271'), 3, 'staff read every week');
reset role;

-- Publishing opens it: week 2 published, she reads its day and can advance.
update public.weeks set is_published = true where block_id = '00000000-0000-0000-0000-00000000b271' and position = 2;
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000002701", "role": "authenticated"}';
select results_eq($$select title from public.workout_days order by title$$, $$values ('Semana dos'), ('Semana uno')$$,
  'publishing a week opens its days');
select results_eq(
  $$select block_position, week, moved from public.advance_week('00000000-0000-0000-0000-00000000a271', 1, 1, '{}', null)$$,
  $$values (1, 2, true)$$, 'she advances into a published week');
reset role;

select * from finish();
rollback;
