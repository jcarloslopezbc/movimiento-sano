-- Program welcome (odd/tasks/e14-wix-parity.md S2): an introduction text and video and a
-- "lo que necesitas" equipment list with product links, per program. Staff edit them; students
-- with an active enrollment in the program read them.
begin;
create extension if not exists pgtap with schema extensions;
select plan(19);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000000f01', 'welcome-a@test.local', '{}'),
  ('00000000-0000-0000-0000-000000000f02', 'welcome-b@test.local', '{}'),
  ('00000000-0000-0000-0000-000000000f03', 'welcome-coach@test.local', '{}');
update public.profiles set role = 'coach' where user_id = '00000000-0000-0000-0000-000000000f03';

insert into public.videos (id, provider, provider_id, title) values
  ('00000000-0000-0000-0000-00000000fa01', 'bunny', 'welcome-guid', 'Introducción');
insert into public.programs (id, slug, title, kind, duration_weeks, is_published, welcome_md, welcome_video_id) values
  ('00000000-0000-0000-0000-00000000fb01', 'welcome', 'Mujer Fuerte', 'core_sano', 48, true, '¡Hola! Bienvenida.', '00000000-0000-0000-0000-00000000fa01');
insert into public.program_equipment (id, program_id, name, url, position) values
  ('00000000-0000-0000-0000-00000000fc01', '00000000-0000-0000-0000-00000000fb01', 'Aro de pilates', 'https://amzn.to/40mD3wv', 1),
  ('00000000-0000-0000-0000-00000000fc02', '00000000-0000-0000-0000-00000000fb01', 'Ligas de tela', null, 2);
insert into public.videos (id, provider, provider_id, title) values
  ('00000000-0000-0000-0000-00000000fa02', 'bunny', 'other-welcome', 'Otra bienvenida'),
  ('00000000-0000-0000-0000-00000000fa03', 'bunny', 'unrelated', 'Sin relación');
insert into public.programs (id, slug, title, kind, duration_weeks, is_published, welcome_md, welcome_video_id) values
  ('00000000-0000-0000-0000-00000000fb02', 'welcome-2', 'Otro', 'core_sano', 48, true, 'secreto B', '00000000-0000-0000-0000-00000000fa02');
insert into public.program_equipment (program_id, name, position) values
  ('00000000-0000-0000-0000-00000000fb02', 'Otro artículo', 1);
insert into public.enrollments (user_id, program_id, status, starts_on, source) values
  ('00000000-0000-0000-0000-000000000f01', '00000000-0000-0000-0000-00000000fb01', 'active', public.access_today(), 'manual');

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000f01", "role": "authenticated"}';
select is((select welcome_md from public.programs where id = '00000000-0000-0000-0000-00000000fb01'), '¡Hola! Bienvenida.', 'an enrolled student reads the welcome text');
select is((select title from public.videos where id = '00000000-0000-0000-0000-00000000fa01'), 'Introducción', 'she reads the welcome video');
select results_eq(
  $$select name, url from public.program_equipment order by position$$,
  $$values ('Aro de pilates'::text, 'https://amzn.to/40mD3wv'::text), ('Ligas de tela', null)$$,
  'she reads the equipment list in order');
select is((select count(*)::int from public.videos where id in ('00000000-0000-0000-0000-00000000fa02', '00000000-0000-0000-0000-00000000fa03')), 0,
  'the welcome video of another program and unrelated videos stay hidden');
select is((select count(*)::int from public.programs where id = '00000000-0000-0000-0000-00000000fb02'), 0, 'another program''s welcome text stays hidden');
select is((select count(*)::int from public.program_equipment where program_id = '00000000-0000-0000-0000-00000000fb02'), 0, 'and its equipment');
select throws_ok(
  $$insert into public.program_equipment (program_id, name, position) values ('00000000-0000-0000-0000-00000000fb01', 'Mío', 3)$$,
  '42501', null, 'a student cannot add equipment');
update public.program_equipment set name = 'x' where id = '00000000-0000-0000-0000-00000000fc01';
select is((select name from public.program_equipment where id = '00000000-0000-0000-0000-00000000fc01'), 'Aro de pilates', 'a student cannot edit equipment');

set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000f02", "role": "authenticated"}';
select is((select count(*)::int from public.program_equipment), 0, 'a student without enrollment reads no equipment');
select is((select count(*)::int from public.videos where id = '00000000-0000-0000-0000-00000000fa01'), 0, 'nor the welcome video');

set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000f03", "role": "authenticated"}';
select lives_ok(
  $$update public.programs set welcome_md = 'Nuevo' where id = '00000000-0000-0000-0000-00000000fb01';
    insert into public.program_equipment (program_id, name, url, position) values ('00000000-0000-0000-0000-00000000fb01', 'Mancuernas', 'https://www.mercadolibre.com.mx/x', 3);
    delete from public.program_equipment where id = '00000000-0000-0000-0000-00000000fc02'$$,
  'staff edit the welcome and the equipment');
select throws_ok(
  $$insert into public.program_equipment (program_id, name, url, position) values ('00000000-0000-0000-0000-00000000fb01', 'Ligas', 'javascript:alert(1)', 4)$$,
  '23514', null, 'an equipment link is https only');
select throws_ok($$insert into public.program_equipment (program_id, name, url, position) values ('00000000-0000-0000-0000-00000000fb01', 'x', 'https://x y', 9)$$, '23514', null, 'a url with a space is refused');
select throws_ok($$insert into public.program_equipment (program_id, name, url, position) values ('00000000-0000-0000-0000-00000000fb01', 'x', 'https://', 9)$$, '23514', null, 'a bare scheme is refused');
select throws_ok($$insert into public.program_equipment (program_id, name, url, position) values ('00000000-0000-0000-0000-00000000fb01', 'x', 'https://' || repeat('a', 500), 9)$$, '23514', null, 'a url over 500 characters is refused');
select ok(not has_function_privilege('anon', 'public.video_readable(uuid)', 'execute'), 'anon cannot execute video_readable');
select throws_ok(
  $$insert into public.program_equipment (program_id, name, position) values ('00000000-0000-0000-0000-00000000fb01', '  ', 4)$$,
  '23514', null, 'equipment has a name');
select throws_ok(
  $$update public.programs set welcome_md = repeat('x', 4001) where id = '00000000-0000-0000-0000-00000000fb01'$$,
  '23514', null, 'the welcome text is at most 4000 characters');

set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select throws_ok($$select * from public.program_equipment$$, '42501', null, 'anonymous visitors read no equipment');

select * from finish();
rollback;
