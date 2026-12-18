-- Welcome unread (odd/tasks/e23-welcome-unread.md S3, S4): a student records that she opened the
-- welcome of a program she is enrolled in; only she sees or changes it, and the time is the server's.
-- Editing the welcome (text, video or equipment) stamps programs.welcome_updated_at.
begin;
create extension if not exists pgtap with schema extensions;
select plan(18);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000000e01', 'reads-a@test.local', '{}'),
  ('00000000-0000-0000-0000-000000000e02', 'reads-b@test.local', '{}'),
  ('00000000-0000-0000-0000-000000000e03', 'reads-coach@test.local', '{}');
update public.profiles set role = 'coach' where user_id = '00000000-0000-0000-0000-000000000e03';

insert into public.programs (id, slug, title, kind, duration_weeks, is_published, welcome_md) values
  ('00000000-0000-0000-0000-00000000eb01', 'reads', 'Mujer Fuerte', 'core_sano', 48, true, 'Hola'),
  ('00000000-0000-0000-0000-00000000eb02', 'reads-2', 'Otro', 'core_sano', 48, true, 'Otro');
insert into public.enrollments (user_id, program_id, status, starts_on, source) values
  ('00000000-0000-0000-0000-000000000e01', '00000000-0000-0000-0000-00000000eb01', 'active', public.access_today(), 'manual'),
  ('00000000-0000-0000-0000-000000000e02', '00000000-0000-0000-0000-00000000eb01', 'active', public.access_today(), 'manual'),
  ('00000000-0000-0000-0000-000000000e01', '00000000-0000-0000-0000-00000000eb02', 'expired', public.access_today() - 400, 'manual');

select is((select welcome_updated_at from public.programs where id = '00000000-0000-0000-0000-00000000eb01'), null::timestamptz,
  'a program created with its welcome has no update stamp');

-- She records her read; the server sets the time, whatever she sends.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000e01", "role": "authenticated"}';
select lives_ok(
  $$insert into public.program_welcome_reads (user_id, program_id, seen_at)
    values ('00000000-0000-0000-0000-000000000e01', '00000000-0000-0000-0000-00000000eb01', '2000-01-01')$$,
  'an enrolled student records that she opened the welcome');
select is((select seen_at from public.program_welcome_reads), now(), 'the server sets the time she opened it');
select lives_ok(
  $$insert into public.program_welcome_reads (user_id, program_id) values ('00000000-0000-0000-0000-000000000e01', '00000000-0000-0000-0000-00000000eb01')
    on conflict (user_id, program_id) do update set seen_at = '2000-01-01'$$,
  'opening it again updates her record');
select is((select seen_at from public.program_welcome_reads), now(), 'an update also takes the server time');
select throws_ok(
  $$insert into public.program_welcome_reads (user_id, program_id) values ('00000000-0000-0000-0000-000000000e02', '00000000-0000-0000-0000-00000000eb01')$$,
  '42501', null, 'she cannot record a read for another student');
select throws_ok(
  $$insert into public.program_welcome_reads (user_id, program_id) values ('00000000-0000-0000-0000-000000000e01', '00000000-0000-0000-0000-00000000eb02')$$,
  '42501', null, 'she cannot record a read for a program whose enrollment expired');
select throws_ok(
  $$update public.program_welcome_reads set program_id = '00000000-0000-0000-0000-00000000eb02'$$,
  '42501', null, 'she cannot move her read to a program she is not actively enrolled in');
select throws_ok(
  $$update public.program_welcome_reads set user_id = '00000000-0000-0000-0000-000000000e02'$$,
  '42501', null, 'she cannot hand her read to another student');
select throws_ok(
  $$delete from public.program_welcome_reads$$,
  '42501', null, 'she cannot delete her reads');

-- Another student sees nothing of hers.
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000e02", "role": "authenticated"}';
select is((select count(*)::int from public.program_welcome_reads), 0, 'another student does not see her read');
update public.program_welcome_reads set seen_at = now() where user_id = '00000000-0000-0000-0000-000000000e01';
reset role;
select is((select count(*)::int from public.program_welcome_reads where user_id = '00000000-0000-0000-0000-000000000e01'), 1, 'and cannot change it');

-- Anonymous visitors have no access.
set local role anon;
select throws_ok($$select * from public.program_welcome_reads$$, '42501', null, 'anonymous visitors cannot read reads');
reset role;

-- Staff edits stamp the welcome as updated.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000e03", "role": "authenticated"}';
update public.programs set title = 'Mujer Fuerte 2' where id = '00000000-0000-0000-0000-00000000eb01';
select is((select welcome_updated_at from public.programs where id = '00000000-0000-0000-0000-00000000eb01'), null::timestamptz,
  'changing something other than the welcome does not stamp it');
update public.programs set welcome_md = 'Hola de nuevo' where id = '00000000-0000-0000-0000-00000000eb01';
select is((select welcome_updated_at from public.programs where id = '00000000-0000-0000-0000-00000000eb01'), now(), 'editing the text stamps it');
reset role;
update public.programs set welcome_updated_at = null where id = '00000000-0000-0000-0000-00000000eb01';
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000e03", "role": "authenticated"}';
insert into public.program_equipment (id, program_id, name, position) values
  ('00000000-0000-0000-0000-00000000ec01', '00000000-0000-0000-0000-00000000eb01', 'Liga', 1);
select is((select welcome_updated_at from public.programs where id = '00000000-0000-0000-0000-00000000eb01'), now(), 'adding equipment stamps it');
reset role;
update public.programs set welcome_updated_at = null where id = '00000000-0000-0000-0000-00000000eb01';
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000e03", "role": "authenticated"}';
update public.program_equipment set name = 'Liga larga' where id = '00000000-0000-0000-0000-00000000ec01';
select is((select welcome_updated_at from public.programs where id = '00000000-0000-0000-0000-00000000eb01'), now(), 'editing equipment stamps it');
reset role;
update public.programs set welcome_updated_at = null where id = '00000000-0000-0000-0000-00000000eb01';
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000e03", "role": "authenticated"}';
delete from public.program_equipment where id = '00000000-0000-0000-0000-00000000ec01';
select is((select welcome_updated_at from public.programs where id = '00000000-0000-0000-0000-00000000eb01'), now(), 'removing equipment stamps it');
reset role;

select * from finish();
rollback;
