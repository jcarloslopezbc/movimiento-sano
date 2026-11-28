-- Profiles and roles (docs/technical-spec.md §4.2, §4.4; odd/tasks/e1-roles.md S1-S3).
begin;
create extension if not exists pgtap with schema extensions;
select plan(49);

-- Fixtures: one user per role. Inserting into auth.users fires the profile trigger.
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'student-a@test.local', '{}'),
  ('00000000-0000-0000-0000-00000000000b', 'student-b@test.local', '{"display_name": "Bea"}'),
  ('00000000-0000-0000-0000-00000000000c', 'coach@test.local', '{}'),
  ('00000000-0000-0000-0000-0000000000ad', 'admin@test.local', '{}'),
  ('00000000-0000-0000-0000-0000000000e1', 'long-name@test.local', jsonb_build_object('display_name', repeat('x', 120))),
  ('00000000-0000-0000-0000-0000000000e2', 'space-cut@test.local', jsonb_build_object('display_name', repeat('x', 79) || ' tail'));
update public.profiles set role = 'coach' where user_id = '00000000-0000-0000-0000-00000000000c';
update public.profiles set role = 'admin' where user_id = '00000000-0000-0000-0000-0000000000ad';

-- S1: every auth user gets a profile, student by default, Mexico City time zone.
select is(
  (select count(*)::int from public.profiles where user_id in (
    '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b',
    '00000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-0000000000ad',
    '00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000e2')),
  6, 'each new auth user gets a profile');
select is(
  (select display_name from public.profiles where user_id = '00000000-0000-0000-0000-0000000000e2'),
  repeat('x', 79), 'a name cut at a space keeps no trailing blank');
select is(
  (select char_length(display_name) from public.profiles where user_id = '00000000-0000-0000-0000-0000000000e1'),
  80, 'a display name longer than 80 characters in the metadata is truncated, not rejected');
select throws_ok(
  $$update public.profiles set display_name = repeat('y', 81) where user_id = '00000000-0000-0000-0000-00000000000a'$$,
  '23514', null, 'display name is at most 80 characters');
select lives_ok(
  $$update public.profiles set display_name = repeat('y', 80) where user_id = '00000000-0000-0000-0000-00000000000a'$$,
  'display name accepts exactly 80 characters');
update public.profiles set display_name = '   ' where user_id = '00000000-0000-0000-0000-00000000000a';
select is(
  (select display_name from public.profiles where user_id = '00000000-0000-0000-0000-00000000000a'),
  null, 'a whitespace-only display name set by update is stored as no name');
update public.profiles set display_name = '  Ana  ' where user_id = '00000000-0000-0000-0000-00000000000a';
select is(
  (select display_name from public.profiles where user_id = '00000000-0000-0000-0000-00000000000a'),
  'Ana', 'a display name set by update is trimmed');
update public.profiles set display_name = '  ' || repeat('z', 80) || '  ' where user_id = '00000000-0000-0000-0000-00000000000a';
select is(
  (select char_length(display_name) from public.profiles where user_id = '00000000-0000-0000-0000-00000000000a'),
  80, 'surrounding spaces do not count toward the 80-character limit');
select throws_ok(
  $$update public.profiles set display_name = '  ' || repeat('z', 81) || '  ' where user_id = '00000000-0000-0000-0000-00000000000a'$$,
  '23514', null, 'a trimmed display name longer than 80 characters is still rejected');
insert into public.profiles (user_id, display_name) values ('00000000-0000-0000-0000-00000000000a', '  ')
on conflict (user_id) do update set display_name = excluded.display_name;
select is(
  (select display_name from public.profiles where user_id = '00000000-0000-0000-0000-00000000000a'),
  null, 'a blank display name written by an upsert is stored as no name');
select throws_ok(
  $$update public.profiles set display_name = '  Zoe  ', timezone = 'Nope/Zone' where user_id = '00000000-0000-0000-0000-00000000000a'$$,
  '23514', 'unknown time zone: Nope/Zone', 'trimming the name does not skip the time zone check');
-- Tabs, line breaks and Unicode spaces (no-break, ideographic, zero-width) are trimmed too.
update public.profiles set display_name = E'\t Ana \n' where user_id = '00000000-0000-0000-0000-00000000000a';
select is(
  (select display_name from public.profiles where user_id = '00000000-0000-0000-0000-00000000000a'),
  'Ana', 'tabs and line breaks around a display name are trimmed');
update public.profiles set display_name = E'\u00a0\u3000\u200b\ufeff' where user_id = '00000000-0000-0000-0000-00000000000a';
select is(
  (select display_name from public.profiles where user_id = '00000000-0000-0000-0000-00000000000a'),
  null, 'a display name made only of Unicode spaces is stored as no name');
update public.profiles set display_name = E'\u2003Ana\u00a0María\u202f' where user_id = '00000000-0000-0000-0000-00000000000a';
select is(
  (select display_name from public.profiles where user_id = '00000000-0000-0000-0000-00000000000a'),
  E'Ana\u00a0María', 'only the ends are trimmed: spaces inside the name are kept');
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000e3', 'unicode-pad@test.local', jsonb_build_object('display_name', E'\u00a0\t Lía \u3000')),
  ('00000000-0000-0000-0000-0000000000e4', 'unicode-cut@test.local', jsonb_build_object('display_name', repeat('x', 79) || E'\u3000tail'));
select is(
  (select display_name from public.profiles where user_id = '00000000-0000-0000-0000-0000000000e3'),
  'Lía', 'sign-up metadata padded with Unicode spaces is trimmed');
select is(
  (select display_name from public.profiles where user_id = '00000000-0000-0000-0000-0000000000e4'),
  repeat('x', 79), 'a sign-up name cut at a Unicode space keeps no trailing blank');
select is(
  has_function_privilege('anon', 'public.normalize_display_name(text)', 'execute'),
  false, 'anonymous users cannot call normalize_display_name');
select is(
  has_function_privilege('authenticated', 'public.normalize_display_name(text)', 'execute'),
  true, 'signed-in users can call normalize_display_name (the write trigger runs as them)');
select is(
  public.normalize_display_name((chr(133) || E'\u2028\u1680Ana' || chr(133)) collate "C"),
  'Ana', 'next line, line separator and Ogham space are trimmed whatever the collation');
select is(
  public.normalize_display_name(E' \U0001F468\u200D\U0001F469\u200D\U0001F467 '),
  E'\U0001F468\u200D\U0001F469\u200D\U0001F467', 'joiners inside an emoji sequence are kept');
select is(
  public.normalize_display_name(E'\u0645\u06CC\u200C\u062E\u0648\u0627\u0647\u0645'),
  E'\u0645\u06CC\u200C\u062E\u0648\u0627\u0647\u0645', 'a name with a zero-width non-joiner is unchanged');
select is(
  (select role::text from public.profiles where user_id = '00000000-0000-0000-0000-00000000000a'),
  'student', 'new profiles are students');
select is(
  (select timezone from public.profiles where user_id = '00000000-0000-0000-0000-00000000000a'),
  'America/Mexico_City', 'time zone defaults to Mexico City');
select is(
  (select display_name from public.profiles where user_id = '00000000-0000-0000-0000-00000000000b'),
  'Bea', 'display name is taken from the sign-up metadata');
select throws_ok(
  $$update public.profiles set role = 'owner' where user_id = '00000000-0000-0000-0000-00000000000a'$$,
  '22P02', null, 'role only accepts student, coach or admin');
select throws_ok(
  $$update public.profiles set timezone = 'Mars/Olympus' where user_id = '00000000-0000-0000-0000-00000000000a'$$,
  '23514', null, 'time zone must be a known IANA name');

-- Anonymous visitors see nothing.
set local role anon;
select throws_ok('select count(*) from public.profiles', '42501', null, 'anon cannot read profiles');
reset role;

-- S2: a student reads only their own profile.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000000a", "role": "authenticated"}';
select is((select count(*)::int from public.profiles), 1, 'a student sees only their own profile');
select ok(public.has_role('student'), 'has_role reports the caller''s role');
select ok(not public.has_role('coach'), 'a student is not staff');

-- S2: a student changes display name and time zone, never the role.
update public.profiles set display_name = 'Ana', timezone = 'America/Tijuana'
  where user_id = '00000000-0000-0000-0000-00000000000a';
select throws_ok(
  $$update public.profiles set role = 'admin' where user_id = '00000000-0000-0000-0000-00000000000a'$$,
  '42501', null, 'a student cannot change their own role');
update public.profiles set display_name = 'Hacked'
  where user_id = '00000000-0000-0000-0000-00000000000b';
select throws_ok(
  $$insert into public.profiles (user_id) values ('00000000-0000-0000-0000-0000000000ff')$$,
  '42501', null, 'a student cannot create profiles');
select throws_ok(
  $$delete from public.profiles where user_id = '00000000-0000-0000-0000-00000000000a'$$,
  '42501', null, 'a student cannot delete profiles');
select throws_ok(
  $$update public.profiles set user_id = '00000000-0000-0000-0000-00000000000b' where user_id = '00000000-0000-0000-0000-00000000000a'$$,
  '42501', null, 'a student cannot move their profile to another user');
select throws_ok(
  $$insert into public.profiles (user_id, role) values ('00000000-0000-0000-0000-00000000000a', 'admin')
    on conflict (user_id) do update set role = 'admin'$$,
  '42501', null, 'a student cannot upsert an admin role');
select throws_ok('select public.handle_new_user()', '42501', null, 'the profile trigger function is not callable');
select throws_ok('select public.profiles_check_timezone()', '42501', null, 'the time zone trigger function is not callable');
reset role;
select is(
  (select display_name || ' ' || timezone from public.profiles where user_id = '00000000-0000-0000-0000-00000000000a'),
  'Ana America/Tijuana', 'a student updates their own display name and time zone');
select is(
  (select display_name from public.profiles where user_id = '00000000-0000-0000-0000-00000000000b'),
  'Bea', 'a student cannot update another student''s profile');

-- S2: coach reads every profile but cannot change roles.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000000c", "role": "authenticated"}';
select ok((select count(*)::int from public.profiles) >= 4, 'a coach sees every profile');
update public.profiles set display_name = 'Coach edit'
  where user_id = '00000000-0000-0000-0000-00000000000b';
select throws_ok(
  $$update public.profiles set role = 'admin' where user_id = '00000000-0000-0000-0000-00000000000a'$$,
  '42501', null, 'a coach cannot change roles');
reset role;
select is(
  (select display_name from public.profiles where user_id = '00000000-0000-0000-0000-00000000000b'),
  'Bea', 'a coach cannot edit a student''s profile');

-- S2: only an admin changes roles, through set_role.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000000c", "role": "authenticated"}';
select throws_ok(
  $$select public.set_role('00000000-0000-0000-0000-00000000000a', 'coach')$$,
  '42501', null, 'set_role refuses non-admins');
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000000ad", "role": "authenticated"}';
select lives_ok(
  $$select public.set_role('00000000-0000-0000-0000-00000000000a', 'coach')$$,
  'an admin changes a role with set_role');
select throws_ok(
  $$select public.set_role('00000000-0000-0000-0000-0000000000ff', 'coach')$$,
  'P0002', null, 'set_role reports an unknown user');
select throws_ok(
  $$select public.set_role('00000000-0000-0000-0000-0000000000ad', 'student')$$,
  'P0001', 'the last admin cannot lose the admin role', 'the last admin cannot demote themselves');
reset role;
update public.profiles set role = 'admin' where user_id = '00000000-0000-0000-0000-0000000000e1';
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000000ad", "role": "authenticated"}';
select lives_ok(
  $$select public.set_role('00000000-0000-0000-0000-0000000000ad', 'coach')$$,
  'an admin can step down while another admin remains');
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000000e1", "role": "authenticated"}';
select throws_ok(
  $$select public.set_role('00000000-0000-0000-0000-0000000000e1', 'student')$$,
  'P0001', 'the last admin cannot lose the admin role', 'the remaining admin is now the last one');
reset role;
select is(
  (select role::text from public.profiles where user_id = '00000000-0000-0000-0000-00000000000a'),
  'coach', 'the role change applies immediately');

select * from finish();
rollback;
