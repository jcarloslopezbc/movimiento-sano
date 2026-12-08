-- Technique reviews (odd/tasks/e15-technique-review.md T1, S1-S2): one settings row with the price
-- staff edit, and one review row per paid checkout. Students only read their own reviews; the server
-- (service role) records payments and uploads; staff answer through answer_technique_review().
begin;
create extension if not exists pgtap with schema extensions;
select plan(27);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000e151', 'ana@review.test'),
  ('00000000-0000-0000-0000-00000000e152', 'bea@review.test'),
  ('00000000-0000-0000-0000-00000000e15c', 'coach@review.test');
update public.profiles set role = 'coach' where user_id = '00000000-0000-0000-0000-00000000e15c';

-- Settings: a single row, price at least the Stripe minimum, off until staff turn it on.
select is((select count(*)::int from public.technique_review_settings), 1, 'there is exactly one settings row');
select is((select is_active from public.technique_review_settings), false, 'the review offer starts off');
select throws_ok($$insert into public.technique_review_settings (id) values (false)$$, '23514', null, 'a second settings row is refused');
select throws_ok($$update public.technique_review_settings set price_mxn = 9.99$$, '23514', null, 'a price under 10 MXN is refused');

-- Reviews recorded by the server (this session is the owner role, as the service client).
select is(
  public.record_technique_review_payment('cs_test_ana_1', '00000000-0000-0000-0000-00000000e151', 25000),
  true,
  'a paid checkout records one review'
);
select is(
  public.record_technique_review_payment('cs_test_ana_1', '00000000-0000-0000-0000-00000000e151', 25000),
  false,
  'a replayed checkout records nothing new'
);
select is((select count(*)::int from public.technique_reviews where provider_session_id = 'cs_test_ana_1'), 1, 'still one review for that checkout');
select is((select status from public.technique_reviews where provider_session_id = 'cs_test_ana_1'), 'awaiting_upload', 'a paid review waits for the video');
select public.record_technique_review_payment('cs_test_bea_1', '00000000-0000-0000-0000-00000000e152', 25000);

select throws_ok(
  $$update public.technique_reviews set status = 'submitted' where provider_session_id = 'cs_test_ana_1'$$,
  '23514', null, 'a review cannot be submitted without its video, exercise and deadline'
);
update public.technique_reviews
  set status = 'submitted', video_provider_id = 'guid-ana-1', video_library_id = '999', exercise = 'Sentadilla búlgara',
      submitted_at = now(), due_at = now() + interval '3 days'
  where provider_session_id = 'cs_test_ana_1';
select is((select status from public.technique_reviews where provider_session_id = 'cs_test_ana_1'), 'submitted', 'the server submits a review with its video');

-- Students.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000e151","role":"authenticated"}', true);
select is((select count(*)::int from public.technique_reviews), 1, 'a student reads only her own reviews');
select is((select price_mxn from public.technique_review_settings) > 0, true, 'a student reads the price');
select throws_ok(
  $$insert into public.technique_reviews (user_id, provider_session_id, price_cents) values ('00000000-0000-0000-0000-00000000e151', 'cs_fake', 1)$$,
  '42501', null, 'a student cannot create a review without paying'
);
select throws_ok($$delete from public.technique_reviews$$, '42501', null, 'a student cannot delete reviews');
select throws_ok(
  $$update public.technique_reviews set answer = 'Perfecto'$$,
  '42501', null, 'a student cannot write an answer'
);
update public.technique_review_settings set price_mxn = 10, is_active = true;
select is((select price_mxn <> 10 and not is_active from public.technique_review_settings), true, 'a student cannot change the price');
select throws_ok(
  $$select public.record_technique_review_payment('cs_fake_2', '00000000-0000-0000-0000-00000000e151', 1)$$,
  '42501', null, 'a student cannot record a payment'
);
select throws_ok(
  $$select public.answer_technique_review((select id from public.technique_reviews limit 1), 'Muy bien')$$,
  '42501', null, 'a student cannot answer a review'
);

-- Staff.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000e15c","role":"authenticated"}', true);
select is((select count(*)::int from public.technique_reviews where provider_session_id like 'cs_test_%'), 2, 'staff read every review');
update public.technique_review_settings set price_mxn = 350, is_active = true;
select is((select price_mxn::text || ' ' || is_active::text from public.technique_review_settings), '350.00 true', 'staff set the price and turn the offer on');
select throws_ok(
  $$select public.answer_technique_review((select id from public.technique_reviews where provider_session_id = 'cs_test_bea_1'), 'Bien')$$,
  'P0001', 'review not submitted', 'a review without a video cannot be answered'
);
select throws_ok(
  $$select public.answer_technique_review((select id from public.technique_reviews where provider_session_id = 'cs_test_ana_1'), '   ')$$,
  '23514', null, 'a blank answer is refused'
);
select lives_ok(
  $$select public.answer_technique_review((select id from public.technique_reviews where provider_session_id = 'cs_test_ana_1'), 'Rodilla alineada; baja más lento.')$$,
  'staff answer a submitted review'
);
select is(
  (select status || ' ' || (answered_by = '00000000-0000-0000-0000-00000000e15c')::text || ' ' || (answered_at is not null)::text
     from public.technique_reviews where provider_session_id = 'cs_test_ana_1'),
  'answered true true',
  'the answer records who answered and when'
);
select throws_ok(
  $$select public.answer_technique_review((select id from public.technique_reviews where provider_session_id = 'cs_test_ana_1'), 'Otra')$$,
  'P0001', 'review not submitted', 'an answered review cannot be answered again'
);

reset role;
set local role anon;
select throws_ok($$select count(*) from public.technique_reviews$$, '42501', null, 'anonymous visitors cannot read reviews');
select throws_ok($$select count(*) from public.technique_review_settings$$, '42501', null, 'anonymous visitors cannot read the price');

select * from finish();
rollback;
