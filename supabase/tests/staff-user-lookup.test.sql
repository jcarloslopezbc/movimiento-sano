-- Staff look up students for manual grants and read the emails of the people in their lists
-- (odd/tasks/e3-payments.md S5). Students and visitors cannot.
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000801', 'Lookup.Student@test.local'),
  ('00000000-0000-0000-0000-0000000008c0', 'lookup-coach@test.local');
update public.profiles set role = 'coach' where user_id = '00000000-0000-0000-0000-0000000008c0';
update public.profiles set display_name = 'Ana' where user_id = '00000000-0000-0000-0000-000000000801';

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000008c0", "role": "authenticated"}';
select results_eq($$select user_id, email, display_name from public.find_user_by_email(' lookup.student@test.local ')$$,
  $$values ('00000000-0000-0000-0000-000000000801'::uuid, 'Lookup.Student@test.local'::text, 'Ana'::text)$$,
  'staff find a user by email, ignoring case and spaces');
select is_empty($$select * from public.find_user_by_email('nobody@test.local')$$, 'an unknown email finds nobody');
select results_eq($$select user_id, email from public.user_emails(array['00000000-0000-0000-0000-000000000801', '00000000-0000-0000-0000-0000000008c0']::uuid[]) order by email$$,
  $$values ('00000000-0000-0000-0000-0000000008c0'::uuid, 'lookup-coach@test.local'::text),
           ('00000000-0000-0000-0000-000000000801'::uuid, 'Lookup.Student@test.local'::text)$$,
  'staff read the emails of a list of users');

set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000801", "role": "authenticated"}';
select throws_ok($$select * from public.find_user_by_email('lookup-coach@test.local')$$, '42501', null,
  'a student cannot look users up');
select throws_ok($$select * from public.user_emails(array['00000000-0000-0000-0000-0000000008c0']::uuid[])$$, '42501', null,
  'a student cannot read emails');
reset role;

set local role anon;
select throws_ok($$select * from public.find_user_by_email('lookup-coach@test.local')$$, '42501', null,
  'anonymous visitors cannot look users up');
select throws_ok($$select * from public.user_emails(array['00000000-0000-0000-0000-0000000008c0']::uuid[])$$, '42501', null,
  'anonymous visitors cannot read emails');
reset role;

select ok(not has_function_privilege('anon', 'public.find_user_by_email(text)', 'execute'), 'anon has no execute on find_user_by_email');
select ok(not has_function_privilege('anon', 'public.user_emails(uuid[])', 'execute'), 'anon has no execute on user_emails');

select * from finish();
rollback;
