-- A review whose upload Bunny reports as failed gets a new video object (odd/tasks/e15-technique-review.md
-- S4; native review advisory on T3): without it the review would stay waiting for a video forever.
-- Service role only; replaces only the video the caller names, while the review waits for one.
create function public.replace_technique_review_video(review uuid, old_video_id text, new_video_id text, library_id text)
returns boolean
language sql
security definer
set search_path = ''
as $$
  with updated as (
    update public.technique_reviews
      set video_provider_id = new_video_id, video_library_id = library_id
      where id = review and status = 'awaiting_upload' and video_provider_id = old_video_id
      returning 1
  )
  select exists (select 1 from updated);
$$;

revoke execute on function public.replace_technique_review_video(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.replace_technique_review_video(uuid, text, text, text) to service_role;
