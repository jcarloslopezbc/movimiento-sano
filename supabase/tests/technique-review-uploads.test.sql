-- Upload steps of a technique review (odd/tasks/e15-technique-review.md T3, S4-S5): the server
-- attaches one video and submits the review through service-only functions.
begin;
create extension if not exists pgtap with schema extensions;
select plan(15);

insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000e351', 'ana@upload.test');
select public.record_technique_review_payment('cs_up_1', '00000000-0000-0000-0000-00000000e351', 35000);
create temporary table review as select id from public.technique_reviews where provider_session_id = 'cs_up_1';
grant select on review to authenticated;

select is(public.attach_technique_review_video((select id from review), 'v-1', '888'), true, 'the server attaches the video');
select is(public.attach_technique_review_video((select id from review), 'v-2', '888'), false, 'a second video is not attached');
select is((select video_provider_id from public.technique_reviews where id = (select id from review)), 'v-1', 'the first video stays');

select is(
  public.submit_technique_review((select id from review), 'Sentadilla', null, '2026-12-07 16:00+00', '2026-12-10 16:00+00'),
  true,
  'the server submits a review with its video'
);
select is(
  (select status || ' ' || exercise || ' ' || due_at::text from public.technique_reviews where id = (select id from review)),
  'submitted Sentadilla 2026-12-10 16:00:00+00',
  'the review records the exercise and the deadline'
);
select is(
  public.submit_technique_review((select id from review), 'Otra', null, now(), now()),
  false,
  'a review is submitted once'
);
select is(public.attach_technique_review_video((select id from review), 'v-3', '888'), false, 'a sent review gets no new video');

select public.record_technique_review_payment('cs_up_2', '00000000-0000-0000-0000-00000000e351', 35000);
select is(
  public.submit_technique_review((select id from public.technique_reviews where provider_session_id = 'cs_up_2'), 'Remo', null, now(), now()),
  false,
  'a review without a video is not submitted'
);

select public.record_technique_review_payment('cs_up_3', '00000000-0000-0000-0000-00000000e351', 35000);
select public.attach_technique_review_video((select id from public.technique_reviews where provider_session_id = 'cs_up_3'), 'v-failed', '888');
select is(
  public.replace_technique_review_video((select id from public.technique_reviews where provider_session_id = 'cs_up_3'), 'v-other', 'v-new', '888'),
  false,
  'a video is replaced only when the caller names the current one'
);
select is(
  public.replace_technique_review_video((select id from public.technique_reviews where provider_session_id = 'cs_up_3'), 'v-failed', 'v-new', '888'),
  true,
  'the server replaces a failed video while the review waits for one'
);
select is(
  public.replace_technique_review_video((select id from review), 'v-1', 'v-x', '888'),
  false,
  'a sent review keeps its video'
);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000e351","role":"authenticated"}', true);
select throws_ok(
  $$select public.attach_technique_review_video((select id from review), 'v-9', '888')$$,
  '42501', null, 'a student cannot attach a video herself'
);
select throws_ok(
  $$select public.submit_technique_review((select id from review), 'x', null, now(), now())$$,
  '42501', null, 'a student cannot submit without the server'
);

select throws_ok(
  $$select public.replace_technique_review_video((select id from review), 'v-1', 'v-9', '888')$$,
  '42501', null, 'a student cannot replace a review video'
);
reset role;
set local role anon;
select throws_ok(
  $$select public.replace_technique_review_video(gen_random_uuid(), 'a', 'b', '888')$$,
  '42501', null, 'anonymous visitors cannot replace a review video'
);

select * from finish();
rollback;
