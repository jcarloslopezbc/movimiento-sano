-- Upload steps of a technique review (odd/tasks/e15-technique-review.md T3, S4-S5). The server
-- (service role) calls these after checking that the review is hers and, for submit, that the video
-- reached the private Bunny library. Students have no write grants on technique_reviews.

-- Sets the review's video once, while it waits for one. False when it already has a video or is no
-- longer waiting.
create function public.attach_technique_review_video(review uuid, video_id text, library_id text)
returns boolean
language sql
security definer
set search_path = ''
as $$
  with updated as (
    update public.technique_reviews
      set video_provider_id = video_id, video_library_id = library_id
      where id = review and status = 'awaiting_upload' and video_provider_id is null
      returning 1
  )
  select exists (select 1 from updated);
$$;

-- Sends a waiting review with its video to the coach. False when it was not waiting or has no video.
create function public.submit_technique_review(
  review uuid, exercise_name text, student_note text, sent_at timestamptz, due timestamptz
)
returns boolean
language sql
security definer
set search_path = ''
as $$
  with updated as (
    update public.technique_reviews
      set status = 'submitted', exercise = exercise_name, note = student_note, submitted_at = sent_at, due_at = due
      where id = review and status = 'awaiting_upload' and video_provider_id is not null
      returning 1
  )
  select exists (select 1 from updated);
$$;

revoke execute on function public.attach_technique_review_video(uuid, text, text) from public, anon, authenticated;
grant execute on function public.attach_technique_review_video(uuid, text, text) to service_role;
revoke execute on function public.submit_technique_review(uuid, text, text, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.submit_technique_review(uuid, text, text, timestamptz, timestamptz) to service_role;
