-- Storefront sheet (odd/tasks/e27-strength-launch.md S2, S3): a signed-in student without the
-- program reads its public description and the names of its blocks, weeks and days, and nothing
-- else: no exercises, sets, videos or guidelines. Only published programs with an active offer.
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000901', 'previewer@test.local');
insert into public.programs (id, slug, title, duration_weeks, is_published, weeks_per_block, description_md) values
  ('00000000-0000-0000-0000-00000000b901', 'prev-open', 'Con vista previa', 16, true, 8, 'Un programa de fuerza.'),
  ('00000000-0000-0000-0000-00000000b902', 'prev-draft', 'Borrador', 16, false, 4, 'Oculto'),
  ('00000000-0000-0000-0000-00000000b903', 'prev-off', 'Sin ofertas', 16, true, 4, 'Sin venta');
insert into public.program_offers (program_id, title, periods, price_mxn, access_months, is_active) values
  ('00000000-0000-0000-0000-00000000b901', 'Bloque', 1, 998, 3, true),
  ('00000000-0000-0000-0000-00000000b902', 'Bloque', 1, 998, 3, true),
  ('00000000-0000-0000-0000-00000000b903', 'Apagada', 1, 998, 3, false);
insert into public.blocks (id, program_id, position, title, goal_md) values
  ('00000000-0000-0000-0000-00000000c901', '00000000-0000-0000-0000-00000000b901', 1, 'Fuerza 01', 'Estímulo inicial'),
  ('00000000-0000-0000-0000-00000000c902', '00000000-0000-0000-0000-00000000b901', 2, 'Fuerza 02', null),
  ('00000000-0000-0000-0000-00000000c903', '00000000-0000-0000-0000-00000000b902', 1, 'Oculto', null),
  ('00000000-0000-0000-0000-00000000c904', '00000000-0000-0000-0000-00000000b903', 1, 'Sin venta', null);
-- One 16-week routine (home) for blocks 1 and 2, and a gym routine with another title for day 1.
insert into public.workout_templates (id, program_id, environment, level, title, cover_weeks) values
  ('00000000-0000-0000-0000-00000000d901', '00000000-0000-0000-0000-00000000b901', 'home', null, 'Casa', 16),
  ('00000000-0000-0000-0000-00000000d902', '00000000-0000-0000-0000-00000000b901', 'gym', null, 'Gimnasio', 8),
  ('00000000-0000-0000-0000-00000000d903', '00000000-0000-0000-0000-00000000b902', 'home', null, 'Borrador', 8);
insert into public.block_templates (block_id, workout_template_id, week_offset) values
  ('00000000-0000-0000-0000-00000000c901', '00000000-0000-0000-0000-00000000d901', 0),
  ('00000000-0000-0000-0000-00000000c902', '00000000-0000-0000-0000-00000000d901', 8),
  ('00000000-0000-0000-0000-00000000c901', '00000000-0000-0000-0000-00000000d902', 0),
  ('00000000-0000-0000-0000-00000000c903', '00000000-0000-0000-0000-00000000d903', 0);
-- Home: day 1 and 2 on week 1 only, day 1 again on weeks 9-10 (block 2 weeks 1-2).
insert into public.workout_days (id, workout_template_id, week_from, week_to, day_index, title) values
  ('00000000-0000-0000-0000-00000000e901', '00000000-0000-0000-0000-00000000d901', 1, 1, 1, 'Tren inferior'),
  ('00000000-0000-0000-0000-00000000e902', '00000000-0000-0000-0000-00000000d901', 1, 2, 2, 'Tren superior y core'),
  ('00000000-0000-0000-0000-00000000e903', '00000000-0000-0000-0000-00000000d901', 9, 10, 1, 'Pierna y glúteo'),
  ('00000000-0000-0000-0000-00000000e904', '00000000-0000-0000-0000-00000000d902', 1, 1, 1, 'Tren inferior gimnasio'),
  ('00000000-0000-0000-0000-00000000e905', '00000000-0000-0000-0000-00000000d903', 1, 1, 1, 'Día oculto');
insert into public.exercises (id, name) values ('00000000-0000-0000-0000-00000000f901', 'Puente');
insert into public.day_exercises (workout_day_id, position, exercise_id) values
  ('00000000-0000-0000-0000-00000000e901', 1, '00000000-0000-0000-0000-00000000f901');

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000901", "role": "authenticated"}';

select results_eq(
  $$select title, description_md from public.storefront_programs() where id::text like '00000000-0000-0000-0000-00000000b9%'$$,
  $$values ('Con vista previa', 'Un programa de fuerza.')$$,
  'a student without enrollments reads the description of the programs on sale');

select results_eq(
  $$select block_position, block_title, block_goal_md, weeks_per_block
      from public.storefront_program_preview()
      where program_id = '00000000-0000-0000-0000-00000000b901'
      group by 1, 2, 3, 4 order by 1$$,
  $$values (1, 'Fuerza 01', 'Estímulo inicial', 8), (2, 'Fuerza 02', null, 8)$$,
  'she reads each block''s position, title, goal and number of weeks');

select results_eq(
  $$select week_position, day_index, day_title
      from public.storefront_program_preview()
      where program_id = '00000000-0000-0000-0000-00000000b901' and block_position = 1 and day_index is not null
      order by 1, 2$$,
  $$values (1, 1, 'Tren inferior'), (1, 2, 'Tren superior y core'), (2, 2, 'Tren superior y core')$$,
  'block 1 lists its days by week, one title per day even when two routine versions name it');

select results_eq(
  $$select week_position, day_index, day_title
      from public.storefront_program_preview()
      where program_id = '00000000-0000-0000-0000-00000000b901' and block_position = 2 and day_index is not null
      order by 1, 2$$,
  $$values (1, 1, 'Pierna y glúteo'), (2, 1, 'Pierna y glúteo')$$,
  'block 2 reads routine weeks 9-10 as its weeks 1-2 (week offset)');

select is_empty(
  $$select * from public.storefront_program_preview() where program_id in
      ('00000000-0000-0000-0000-00000000b902', '00000000-0000-0000-0000-00000000b903')$$,
  'unpublished programs and programs without an active offer show no preview');

select is(
  (select array_agg(a order by a) from unnest(array(
     select pg_catalog.pg_get_function_result('public.storefront_program_preview()'::regprocedure)::text))
   as t(a)),
  array['TABLE(program_id uuid, block_position integer, block_title text, block_goal_md text, weeks_per_block integer, week_position integer, day_index integer, day_title text, week_published boolean)'],
  'it returns names only: no exercises, sets, videos or guidelines');

select is_empty($$select * from public.workout_days$$, 'the routine tables stay closed to her');
select is_empty($$select * from public.day_exercises$$, 'her exercises stay closed to her');
reset role;
set local role anon;
select throws_ok($$select * from public.storefront_program_preview()$$, '42501', null, 'anonymous visitors read no preview');
reset role;

select * from finish();
rollback;
