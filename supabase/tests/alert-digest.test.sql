-- Daily alert digest claim (odd/tasks/e7-check-ins.md T4, S6).
begin;
create extension if not exists pgtap with schema extensions;
select plan(23);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000d01', 'digest-student@test.local'),
  ('00000000-0000-0000-0000-000000000d02', 'digest-student2@test.local'),
  ('00000000-0000-0000-0000-000000000d0c', 'digest-coach@test.local'),
  ('00000000-0000-0000-0000-000000000d0a', 'digest-admin@test.local');
update public.profiles set role = 'coach' where user_id = '00000000-0000-0000-0000-000000000d0c';
update public.profiles set role = 'admin' where user_id = '00000000-0000-0000-0000-000000000d0a';
update public.profiles set display_name = 'Ana' where user_id = '00000000-0000-0000-0000-000000000d01';

update public.alert_settings set last_digest_at = null;
delete from public.alerts;
insert into public.alerts (user_id, kind, created_at) values
  ('00000000-0000-0000-0000-000000000d01', 'inactive', now() - interval '2 days');

-- First digest: every unresolved alert, staff recipients only.
create temp table first_claim as select public.claim_alert_digest() as r;
select is((select jsonb_array_length(r -> 'alerts') from first_claim), 1, 'the first digest covers the unresolved alerts');
select is((select r -> 'alerts' -> 0 ->> 'student' from first_claim), 'Ana', 'the alert carries the student name');
select is((select r -> 'alerts' -> 0 ->> 'kind' from first_claim), 'inactive', 'the alert carries its kind');
select is((select r -> 'recipients' from first_claim),
  (select jsonb_agg(u.email order by u.email) from public.profiles p join auth.users u on u.id = p.user_id where p.role in ('coach', 'admin')),
  'recipients are all the staff (coach and admin)');
select ok((select (r -> 'recipients') @> '["digest-admin@test.local", "digest-coach@test.local"]'::jsonb
  and not ((r -> 'recipients') ? 'digest-student@test.local') from first_claim), 'the test staff are in, students are out');
select ok((select last_digest_at is not null from public.alert_settings), 'the claim moves the marker');
select is((select (r ->> 'claimed')::timestamptz from first_claim), (select last_digest_at from public.alert_settings),
  'the marker is the claimed instant');

-- Nothing new: empty and the marker stays.
create temp table empty_claim as select public.claim_alert_digest() as r;
select is((select jsonb_array_length(r -> 'alerts') from empty_claim), 0, 'a second claim finds no alerts');
select is((select r -> 'claimed' from empty_claim), 'null'::jsonb, 'an empty claim claims nothing');
select is((select (r ->> 'claimed')::timestamptz from first_claim), (select last_digest_at from public.alert_settings),
  'an empty claim leaves the marker');

-- Only alerts after the previous digest; resolved ones never.
insert into public.alerts (user_id, kind, created_at) values
  ('00000000-0000-0000-0000-000000000d02', 'pain_reported', clock_timestamp());
insert into public.alerts (user_id, kind, status, resolved_at) values
  ('00000000-0000-0000-0000-000000000d02', 'inactive', 'resolved', now());
create temp table next_claim as select public.claim_alert_digest() as r;
select is((select jsonb_array_length(r -> 'alerts') from next_claim), 1, 'the next digest has only the new unresolved alert');
select is((select r -> 'alerts' -> 0 ->> 'kind' from next_claim), 'pain_reported', 'and it is the new one');
select is((select r -> 'alerts' -> 0 ->> 'student' from next_claim), 'digest-student2@test.local', 'a student without a name shows her email');

-- Release gives the window back; a stale release does nothing.
select is(public.release_alert_digest((select (r ->> 'previous')::timestamptz from next_claim), (select (r ->> 'claimed')::timestamptz from next_claim)),
  true, 'releasing the claim restores the marker');
select is((select jsonb_array_length(public.claim_alert_digest() -> 'alerts')), 1, 'the released alert is claimed again');
select is(public.release_alert_digest(null, '2000-01-01'::timestamptz), false, 'a stale release changes nothing');

-- Hosted Postgres installs pg-safeupdate, which rejects a WHERE-less UPDATE ("UPDATE requires a
-- WHERE clause"); this local database does not, so the regression is pinned on the function text.
select ok(
  (select prosrc from pg_proc where proname = 'claim_alert_digest' and pronamespace = 'public'::regnamespace)
    ~* 'update public\.alert_settings set last_digest_at = claimed\s+where\s+id',
  'moving the digest marker targets the settings row in its WHERE clause');
insert into public.alerts (user_id, kind, created_at) values
  ('00000000-0000-0000-0000-000000000d02', 'high_fatigue_streak', clock_timestamp());
select lives_ok($$select public.claim_alert_digest()$$, 'a claim with alerts still moves the marker');
select is((select jsonb_array_length(public.claim_alert_digest() -> 'alerts')), 0, 'and the claimed alert is consumed');

-- Locked down.
set local role authenticated;
select throws_ok($$select public.claim_alert_digest()$$, '42501', null, 'signed-in users cannot claim a digest');
select throws_ok($$select public.release_alert_digest(null, now())$$, '42501', null, 'signed-in users cannot release a digest');
reset role;

set local role anon;
select throws_ok($$select public.claim_alert_digest()$$, '42501', null, 'anonymous callers cannot claim a digest');
select throws_ok($$select public.release_alert_digest(null, now())$$, '42501', null, 'anonymous callers cannot release a digest');
reset role;

select * from finish();
rollback;
