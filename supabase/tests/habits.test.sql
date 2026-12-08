-- Weekly habits (odd/tasks/e14-wix-parity.md S4): staff keep the list, seeded with the bitácora
-- habits; a student checks a habit on a day of the current week up to today, only for herself.
begin;
create extension if not exists pgtap with schema extensions;
select plan(18);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000000e01', 'habit-a@test.local', '{}'),
  ('00000000-0000-0000-0000-000000000e02', 'habit-b@test.local', '{}'),
  ('00000000-0000-0000-0000-000000000e03', 'habit-coach@test.local', '{}');
update public.profiles set role = 'coach' where user_id = '00000000-0000-0000-0000-000000000e03';

select results_eq(
  $$select title from public.habits where position <= 5 order by position$$,
  $$values ('Moverme'), ('Tomar dos litros de agua.'), ('Verduras en cada comida'), ('Horario para dormir'), ('Tomar el sol')$$,
  'the list starts with the five bitácora habits, in order');

-- Students cannot call access_today(): the test dates are computed before switching role.
create temp table test_days as
  select public.access_today() as today, public.week_start(public.access_today()) as monday,
         (select count(*)::int from public.habits) as habits;
grant select on test_days to authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000e01", "role": "authenticated"}';

select is((select count(*)::int from public.habits), (select habits from test_days), 'a student reads the habits');
select throws_ok(
  $$insert into public.habits (title, position) values ('Mío', 9)$$,
  '42501', null, 'a student cannot add habits');

select lives_ok(
  $$insert into public.habit_checks (user_id, habit_id, day)
    select '00000000-0000-0000-0000-000000000e01', id, (select today from test_days) from public.habits where position = 1$$,
  'a student checks a habit today');
select lives_ok(
  $$insert into public.habit_checks (user_id, habit_id, day)
    select '00000000-0000-0000-0000-000000000e01', id, (select monday from test_days) from public.habits where position = 2$$,
  'she checks a habit on an earlier day of this week');
select throws_ok(
  $$insert into public.habit_checks (user_id, habit_id, day)
    select '00000000-0000-0000-0000-000000000e01', id, (select today from test_days) + 1 from public.habits where position = 3$$,
  '42501', null, 'she cannot check a day that has not come');
select throws_ok(
  $$insert into public.habit_checks (user_id, habit_id, day)
    select '00000000-0000-0000-0000-000000000e01', id, (select monday from test_days) - 1 from public.habits where position = 3$$,
  '42501', null, 'she cannot check a day of an earlier week');
select throws_ok(
  $$insert into public.habit_checks (user_id, habit_id, day)
    select '00000000-0000-0000-0000-000000000e02', id, (select today from test_days) from public.habits where position = 3$$,
  '42501', null, 'she cannot check a habit for someone else');
select lives_ok(
  $$delete from public.habit_checks where habit_id = (select id from public.habits where position = 2)$$,
  'she unchecks a habit');
select is((select count(*)::int from public.habit_checks), 1, 'she reads her own checks');
select throws_ok(
  $$update public.habit_checks set day = day - 14$$,
  '42501', null, 'checks cannot be updated, so a day cannot be moved to an old week');
reset role;
insert into public.habits (id, title, position, is_active) values ('00000000-0000-0000-0000-000000000e99', 'Oculto', 99, false);
set local role authenticated;
select throws_ok(
  $$insert into public.habit_checks (user_id, habit_id, day)
    values ('00000000-0000-0000-0000-000000000e01', '00000000-0000-0000-0000-000000000e99', (select today from test_days))$$,
  '42501', null, 'she cannot check a hidden habit');

set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000e02", "role": "authenticated"}';
select is((select count(*)::int from public.habit_checks), 0, 'another student does not read her checks');
delete from public.habit_checks;

set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000e03", "role": "authenticated"}';
select is((select count(*)::int from public.habit_checks), 1, 'staff read every check, and another student deleted none');
select lives_ok(
  $$insert into public.habits (title, position) values ('Estirar', 6);
    update public.habits set is_active = false where title = 'Tomar el sol'$$,
  'staff add and deactivate habits');
select throws_ok(
  $$insert into public.habits (title, position) values ('   ', 7)$$,
  '23514', null, 'a habit has a title');

set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select throws_ok($$select * from public.habits$$, '42501', null, 'anonymous visitors read no habits');
select throws_ok($$select public.habit_day_open(current_date)$$, '42501', null, 'anonymous visitors cannot call habit_day_open');

select * from finish();
rollback;
