-- Onboarding answers (docs/technical-spec.md §4.2, §10; odd/tasks/e4-onboarding.md S4).
begin;
create extension if not exists pgtap with schema extensions;
select plan(15);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000000901', 'onb-student-a@test.local', '{}'),
  ('00000000-0000-0000-0000-000000000902', 'onb-student-b@test.local', '{}'),
  ('00000000-0000-0000-0000-000000000903', 'onb-coach@test.local', '{}');
update public.profiles set role = 'coach' where user_id = '00000000-0000-0000-0000-000000000903';

-- Student A answers for herself.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000901", "role": "authenticated"}';

select lives_ok(
  $$insert into public.onboarding_answers (user_id, goal, environment, level, postpartum_status, conditions, legal_version)
    values ('00000000-0000-0000-0000-000000000901', 'fat_loss', 'home', 'basic', 'under_6_months',
            array['Dolor lumbar', 'Rodilla'], 'draft-2026-12-04')$$,
  'a student saves her own answers');
select is(
  (select count(*)::int from public.onboarding_answers),
  1, 'she reads her own answers');
select isnt(
  (select health_disclaimer_accepted_at from public.onboarding_answers), null,
  'the health disclaimer acceptance is stamped by the database');
select isnt(
  (select privacy_accepted_at from public.onboarding_answers), null,
  'the privacy acceptance is stamped by the database');
select throws_ok(
  $$insert into public.onboarding_answers (user_id, goal, environment, level, postpartum_status, legal_version)
    values ('00000000-0000-0000-0000-000000000901', 'strength', 'gym', 'advanced', 'no', 'draft-2026-12-04')$$,
  '23505', null, 'she answers only once');
select throws_ok(
  $$insert into public.onboarding_answers (user_id, goal, environment, level, postpartum_status, legal_version)
    values ('00000000-0000-0000-0000-000000000902', 'strength', 'gym', 'advanced', 'no', 'draft-2026-12-04')$$,
  '42501', null, 'she cannot answer for another student');
select throws_ok(
  $$update public.onboarding_answers set level = 'advanced'$$,
  '42501', null, 'she cannot change her answers');
select throws_ok(
  $$delete from public.onboarding_answers$$,
  '42501', null, 'she cannot delete her answers');

-- Student B: not A's answers; the database refuses values outside the lists and forged stamps.
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000902", "role": "authenticated"}';
select is(
  (select count(*)::int from public.onboarding_answers),
  0, 'another student cannot read her answers');
select throws_ok(
  $$insert into public.onboarding_answers (user_id, goal, environment, level, postpartum_status, conditions, legal_version)
    values ('00000000-0000-0000-0000-000000000902', 'strength', 'gym', 'basic', 'no', array['Migraña'], 'draft-2026-12-04')$$,
  '23514', null, 'a condition outside the list is refused');
select throws_ok(
  $$insert into public.onboarding_answers (user_id, goal, environment, level, postpartum_status, legal_version)
    values ('00000000-0000-0000-0000-000000000902', 'bulk', 'gym', 'basic', 'no', 'draft-2026-12-04')$$,
  '22P02', null, 'a goal outside the list is refused');
select throws_ok(
  $$insert into public.onboarding_answers (user_id, goal, environment, level, postpartum_status, legal_version)
    values ('00000000-0000-0000-0000-000000000902', 'strength', 'gym', 'basic', 'no', ' ')$$,
  '23514', null, 'the accepted legal version is required');
select throws_ok(
  $$insert into public.onboarding_answers (user_id, goal, environment, level, postpartum_status, legal_version, privacy_accepted_at)
    values ('00000000-0000-0000-0000-000000000902', 'strength', 'gym', 'basic', 'no', 'draft-2026-12-04', '2020-01-01')$$,
  '42501', null, 'a student cannot set the acceptance stamps');

-- Staff read everyone's answers; anonymous visitors read nothing.
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000903", "role": "authenticated"}';
select is(
  (select conditions from public.onboarding_answers where user_id = '00000000-0000-0000-0000-000000000901'),
  array['Dolor lumbar', 'Rodilla'], 'the coach reads a student''s answers');
reset role;
set local role anon;
select throws_ok(
  $$select * from public.onboarding_answers$$,
  '42501', null, 'anonymous visitors cannot read answers');
reset role;

select * from finish();
rollback;
