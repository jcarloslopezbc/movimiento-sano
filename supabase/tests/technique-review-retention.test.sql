-- Retention of review videos (odd/tasks/e15-technique-review.md T5, S7): 30 days after the answer
-- the server deletes the video from Bunny and marks it; the written answer stays.
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000e551', 'ana@retention.test');
select public.record_technique_review_payment(s, '00000000-0000-0000-0000-00000000e551', 35000)
  from unnest(array['cs_ret_old', 'cs_ret_new', 'cs_ret_open']) as s;
update public.technique_reviews
  set status = 'submitted', video_provider_id = provider_session_id || '-video', video_library_id = '88888', exercise = 'Remo',
      submitted_at = now() - interval '40 days', due_at = now() - interval '37 days'
  where provider_session_id like 'cs_ret_%';
update public.technique_reviews
  set status = 'answered', answer = 'Bien', answered_at = now() - interval '31 days'
  where provider_session_id = 'cs_ret_old';
update public.technique_reviews
  set status = 'answered', answer = 'Bien', answered_at = now() - interval '29 days'
  where provider_session_id = 'cs_ret_new';

select is(
  (select array_agg(video_id) from public.expired_technique_review_videos() where video_id like 'cs_ret_%'),
  array['cs_ret_old-video'],
  'only a video answered more than 30 days ago expires (not a recent answer, not an unanswered review)'
);
select is(
  (select library_id from public.expired_technique_review_videos() where video_id = 'cs_ret_old-video'),
  '88888',
  'it names the library of the video'
);

select lives_ok(
  $$select public.mark_technique_review_video_deleted((select id from public.technique_reviews where provider_session_id = 'cs_ret_old'))$$,
  'the server marks the video deleted'
);
select is(
  (select (video_deleted_at is not null)::text || ' ' || answer from public.technique_reviews where provider_session_id = 'cs_ret_old'),
  'true Bien',
  'the answer stays after the video is deleted'
);
select is(
  (select count(*)::int from public.expired_technique_review_videos() where video_id like 'cs_ret_%'),
  0,
  'a deleted video does not expire again'
);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000e551","role":"authenticated"}', true);
select throws_ok($$select * from public.expired_technique_review_videos()$$, '42501', null, 'a student cannot list expiring videos');
select throws_ok(
  $$select public.mark_technique_review_video_deleted('00000000-0000-0000-0000-000000000000')$$,
  '42501', null, 'a student cannot mark a video deleted'
);
reset role;
select is((select count(*)::int from public.technique_reviews where provider_session_id like 'cs_ret_%'), 3, 'no review row is deleted');

select * from finish();
rollback;
