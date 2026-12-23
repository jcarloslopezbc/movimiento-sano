-- Push notifications (odd/tasks/push-notifications.md S1, S2, S5): a device subscription belongs to
-- its owner and nobody else (not even staff), a shared device follows the last sign-in, the inbox
-- is readable and markable only by its recipient, and delivery rows are service-role only.
begin;
create extension if not exists pgtap with schema extensions;
select plan(51);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000000f01', 'push-a@test.local', '{}'),
  ('00000000-0000-0000-0000-000000000f02', 'push-b@test.local', '{}'),
  ('00000000-0000-0000-0000-000000000f03', 'push-coach@test.local', '{}');
update public.profiles set role = 'coach' where user_id = '00000000-0000-0000-0000-000000000f03';

-- A student registers her phone.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000f01", "role": "authenticated"}';
select lives_ok(
  $$select public.register_push_subscription('https://push.example/a-1',
    'BP5s1o1Fr6xkz9pQmvq1oMOq4Vd0o2Yb8jJ7xKcKkq0o1n2b3c4d5e6f7g8h9i0j1k2l3m4n5o6p7q8r9s0t',
    'auth-a-1-0123456789', 'iPhone')$$,
  'a student registers this device');
select is((select count(*)::int from public.push_subscriptions), 1, 'she sees her own subscription');
select is((select user_id from public.push_subscriptions), '00000000-0000-0000-0000-000000000f01'::uuid,
  'the subscription belongs to her');
select throws_ok(
  $$select public.register_push_subscription('http://push.example/insecure',
    'BP5s1o1Fr6xkz9pQmvq1oMOq4Vd0o2Yb8jJ7xKcKkq0o1n2b3c4d5e6f7g8h9i0j1k2l3m4n5o6p7q8r9s0t',
    'auth-a-1-0123456789')$$,
  '22023', null, 'an endpoint that is not https is refused');
select throws_ok(
  $$select public.register_push_subscription('https://push.example/too-short',
    'short', 'auth-a-1-0123456789')$$,
  '22023', null, 'a malformed key is refused');
select throws_ok(
  $$insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
    values ('00000000-0000-0000-0000-000000000f01', 'https://push.example/direct',
      'BP5s1o1Fr6xkz9pQmvq1oMOq4Vd0o2Yb8jJ7xKcKkq0o1n2b3c4d5e6f7g8h9i0j1k2l3m4n5o6p7q8r9s0t',
      'auth-a-1-0123456789')$$,
  '42501', null, 'a client cannot insert a subscription directly');
select throws_ok($$delete from public.push_subscriptions$$, '42501', null,
  'a client cannot delete a subscription directly');

-- Another student registers his own device and sees only his own row.
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000f02", "role": "authenticated"}';
select lives_ok(
  $$select public.register_push_subscription('https://push.example/b-1',
    'BP5s1o1Fr6xkz9pQmvq1oMOq4Vd0o2Yb8jJ7xKcKkq0o1n2b3c4d5e6f7g8h9i0j1k2l3m4n5o6p7q8r9s0t',
    'auth-b-1-0123456789', 'Android')$$,
  'another student registers his device');
select is((select count(*)::int from public.push_subscriptions), 1, 'he does not see her subscription');
select lives_ok(
  $$select public.register_push_subscription('https://push.example/a-1',
    'BP5s1o1Fr6xkz9pQmvq1oMOq4Vd0o2Yb8jJ7xKcKkq0o1n2b3c4d5e6f7g8h9i0j1k2l3m4n5o6p7q8r9s0t',
    'auth-a-1-0123456789', 'Android')$$,
  'a device previously registered to someone else can be registered again');
reset role;
select is((select count(*)::int from public.push_subscriptions where endpoint = 'https://push.example/a-1'), 1,
  'the shared device has one row');
select is((select user_id from public.push_subscriptions where endpoint = 'https://push.example/a-1'),
  '00000000-0000-0000-0000-000000000f02'::uuid, 'the last sign-in owns the device');
select is((select count(*)::int from public.push_subscriptions where user_id = '00000000-0000-0000-0000-000000000f01'), 0,
  'her old registration left with the device');

-- She cannot delete a device that is not hers.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000f01", "role": "authenticated"}';
select lives_ok(
  $$select public.unregister_push_subscription('https://push.example/a-1')$$,
  'unregistering a device that is not hers runs without error');
reset role;
select is((select count(*)::int from public.push_subscriptions where endpoint = 'https://push.example/a-1'), 1,
  'and leaves the other student''s device untouched');

-- At most five devices per student: the oldest registrations go.
insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values
  ('00000000-0000-0000-0000-000000000f02', 'https://push.example/b-2', 'BP5s1o1Fr6xkz9pQmvq1oMOq4Vd0o2Yb8jJ7xKcKkq0o1n2b3c4d5e6f7g8h9i0j1k2l3m4n5o6p7q8r9s0t', 'auth-b-2-0123456789'),
  ('00000000-0000-0000-0000-000000000f02', 'https://push.example/b-3', 'BP5s1o1Fr6xkz9pQmvq1oMOq4Vd0o2Yb8jJ7xKcKkq0o1n2b3c4d5e6f7g8h9i0j1k2l3m4n5o6p7q8r9s0t', 'auth-b-3-0123456789'),
  ('00000000-0000-0000-0000-000000000f02', 'https://push.example/b-4', 'BP5s1o1Fr6xkz9pQmvq1oMOq4Vd0o2Yb8jJ7xKcKkq0o1n2b3c4d5e6f7g8h9i0j1k2l3m4n5o6p7q8r9s0t', 'auth-b-4-0123456789'),
  ('00000000-0000-0000-0000-000000000f02', 'https://push.example/b-5', 'BP5s1o1Fr6xkz9pQmvq1oMOq4Vd0o2Yb8jJ7xKcKkq0o1n2b3c4d5e6f7g8h9i0j1k2l3m4n5o6p7q8r9s0t', 'auth-b-5-0123456789');
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000f02", "role": "authenticated"}';
select lives_ok(
  $$select public.register_push_subscription('https://push.example/b-6',
    'BP5s1o1Fr6xkz9pQmvq1oMOq4Vd0o2Yb8jJ7xKcKkq0o1n2b3c4d5e6f7g8h9i0j1k2l3m4n5o6p7q8r9s0t',
    'auth-b-6-0123456789')$$,
  'a sixth device is registered');
reset role;
select is((select count(*)::int from public.push_subscriptions where user_id = '00000000-0000-0000-0000-000000000f02'), 5,
  'only five devices are kept');
select is((select count(*)::int from public.push_subscriptions where endpoint = 'https://push.example/b-1'), 0,
  'the oldest registration is the one dropped');

-- Staff cannot read anyone's endpoints.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000f03", "role": "authenticated"}';
select is((select count(*)::int from public.push_subscriptions), 0, 'staff do not see a student''s subscriptions');

-- Signing out of every device drops all of her subscriptions and nobody else's.
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000f02", "role": "authenticated"}';
select lives_ok($$select public.delete_my_push_subscriptions()$$, 'a student deletes all of her subscriptions');
reset role;
select is((select count(*)::int from public.push_subscriptions), 0, 'no subscription of hers remains');

-- A device exists for the delivery checks below.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000f01", "role": "authenticated"}';
select lives_ok(
  $$select public.register_push_subscription('https://push.example/a-2',
    'BP5s1o1Fr6xkz9pQmvq1oMOq4Vd0o2Yb8jJ7xKcKkq0o1n2b3c4d5e6f7g8h9i0j1k2l3m4n5o6p7q8r9s0t',
    'auth-a-2-0123456789')$$,
  'she registers a device again');
reset role;

-- Inbox: the server records a notice; only its recipient reads it and marks it read.
insert into public.notifications (id, user_id, audience, kind, title, body, url, dedup_key) values
  ('00000000-0000-0000-0000-000000000fa1', '00000000-0000-0000-0000-000000000f01', 'student',
   'student.payment_confirmed', 'Pago confirmado', 'Tu programa ya está activo.', '/app', 'payment:p-1');
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000f01", "role": "authenticated"}';
select is((select count(*)::int from public.notifications), 1, 'the student sees her notice');
select is((select read_at from public.notifications), null::timestamptz, 'it starts unread');
select throws_ok(
  $$insert into public.notifications (user_id, audience, kind, title, body, url)
    values ('00000000-0000-0000-0000-000000000f01', 'student', 'student.x', 'T', 'B', '/app')$$,
  '42501', null, 'a client cannot insert a notice');
select throws_ok($$update public.notifications set read_at = null$$, '42501', null,
  'a client cannot stamp read_at directly');
select throws_ok($$delete from public.notifications$$, '42501', null, 'a client cannot delete a notice');

set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000f02", "role": "authenticated"}';
select is((select count(*)::int from public.notifications), 0, 'another student does not see her notice');
select lives_ok(
  $$select public.mark_notification_read('00000000-0000-0000-0000-000000000fa1')$$,
  'marking someone else''s notice runs without error');
reset role;
select is((select read_at from public.notifications where id = '00000000-0000-0000-0000-000000000fa1'), null::timestamptz,
  'and leaves her notice unread');

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000f01", "role": "authenticated"}';
select lives_ok($$select public.mark_notification_read('00000000-0000-0000-0000-000000000fa1')$$,
  'the student marks her notice read');
select is((select read_at from public.notifications where id = '00000000-0000-0000-0000-000000000fa1'), now(),
  'the server stamps when she read it');

-- Dedup: the same fact recorded twice leaves one notice.
reset role;
select lives_ok(
  $$insert into public.notifications (user_id, audience, kind, title, body, url, dedup_key)
    values ('00000000-0000-0000-0000-000000000f01', 'student', 'student.payment_confirmed',
      'Pago confirmado', 'Tu programa ya está activo.', '/app', 'payment:p-1')
    on conflict (user_id, dedup_key) do nothing$$,
  'recording the same fact again is ignored');
select is((select count(*)::int from public.notifications where user_id = '00000000-0000-0000-0000-000000000f01'), 1,
  'one notice for the same fact');
select throws_ok(
  $$insert into public.notifications (user_id, audience, kind, title, body, url)
    values ('00000000-0000-0000-0000-000000000f01', 'student', 'student.x', 'T', 'B', 'https://evil.example')$$,
  '23514', null, 'a notice must point inside the app');
select throws_ok(
  $$insert into public.notifications (user_id, audience, kind, title, body, url)
    values ('00000000-0000-0000-0000-000000000f01', 'other', 'student.x', 'T', 'B', '/app')$$,
  '23514', null, 'a notice must name student or staff as its audience');

-- Marking everything read.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000f01", "role": "authenticated"}';
select lives_ok($$select public.mark_all_notifications_read()$$, 'she marks all of her notices read');
reset role;
select is((select count(*)::int from public.notifications where user_id = '00000000-0000-0000-0000-000000000f01' and read_at is null), 0,
  'nothing of hers stays unread');

-- Anonymous visitors have no access at all.
set local role anon;
select throws_ok($$select * from public.notifications$$, '42501', null, 'anonymous visitors cannot read the inbox');
select throws_ok($$select * from public.push_subscriptions$$, '42501', null, 'anonymous visitors cannot read subscriptions');
select throws_ok(
  $$select public.register_push_subscription('https://push.example/anon',
    'BP5s1o1Fr6xkz9pQmvq1oMOq4Vd0o2Yb8jJ7xKcKkq0o1n2b3c4d5e6f7g8h9i0j1k2l3m4n5o6p7q8r9s0t',
    'auth-anon-0123456789')$$,
  '42501', null, 'anonymous visitors cannot register a device');
reset role;

-- Deliveries: claimed with a lease, service role only.
insert into public.notification_deliveries (notification_id, subscription_id)
  select '00000000-0000-0000-0000-000000000fa1', id
  from public.push_subscriptions where endpoint = 'https://push.example/a-2';
select is((select count(*)::int from public.claim_notification_deliveries(10)), 1,
  'the dispatcher claims the due delivery');
select is((select attempts from public.notification_deliveries), 1, 'the claim counts one attempt');
select is((select next_attempt_at > now() + interval '9 minutes' from public.notification_deliveries), true,
  'the claim holds a 10 minute lease so a slow batch is not re-claimed and pushed twice');
select is((select count(*)::int from public.claim_notification_deliveries(10)), 0,
  'a second claim right away gets nothing');
select is((select endpoint from public.claim_notification_deliveries(10)), null::text,
  'the lease also hides the endpoint from the second claim');

-- A device that changed hands never delivers the previous owner's queued notice (R3-001).
insert into public.notification_deliveries (notification_id, subscription_id)
  select '00000000-0000-0000-0000-000000000fa1', id
  from public.push_subscriptions where endpoint = 'https://push.example/a-2'
  on conflict (notification_id, subscription_id) do update set status = 'pending', next_attempt_at = now();
update public.notification_deliveries set next_attempt_at = now() - interval '1 hour';
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000f02", "role": "authenticated"}';
select lives_ok(
  $$select public.register_push_subscription('https://push.example/a-2',
    'BP5s1o1Fr6xkz9pQmvq1oMOq4Vd0o2Yb8jJ7xKcKkq0o1n2b3c4d5e6f7g8h9i0j1k2l3m4n5o6p7q8r9s0t',
    'auth-b-9-0123456789')$$,
  'a student registers the device that belonged to another account');
reset role;
select is((select count(*)::int from public.claim_notification_deliveries(10)), 0,
  'the previous owner''s notice is not claimed for the new owner''s device');
select is((select count(*)::int from public.notification_deliveries where status = 'pending'), 0,
  'and it is dropped from the queue instead of waiting for that device');
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000f01", "role": "authenticated"}';
select throws_ok($$select * from public.notification_deliveries$$, '42501', null,
  'a signed-in user cannot read delivery rows');
select throws_ok($$select * from public.claim_notification_deliveries(1)$$, '42501', null,
  'a signed-in user cannot claim deliveries');
reset role;

select * from finish();
rollback;
