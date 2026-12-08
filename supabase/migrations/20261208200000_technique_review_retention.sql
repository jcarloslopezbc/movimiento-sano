-- Retention of technique-review videos (odd/tasks/e15-technique-review.md T5, S7): "30 días después
-- de la respuesta" the server deletes the video from the private Bunny library and marks the
-- review; the written answer stays. Only the server (service role, daily cron route) calls these.

-- Videos answered more than 30 days ago that are still in the library, oldest first, at most 50 per
-- run (the next run continues).
create function public.expired_technique_review_videos()
returns table (review uuid, video_id text, library_id text)
language sql
stable
security definer
set search_path = ''
as $$
  select id, video_provider_id, video_library_id
    from public.technique_reviews
    where status = 'answered'
      and answered_at <= now() - interval '30 days'
      and video_provider_id is not null
      and video_deleted_at is null
    order by answered_at
    limit 50;
$$;

-- Marks the video deleted once Bunny confirmed it (or no longer has it).
create function public.mark_technique_review_video_deleted(review uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.technique_reviews set video_deleted_at = now() where id = review and video_deleted_at is null;
$$;

revoke execute on function public.expired_technique_review_videos() from public, anon, authenticated;
grant execute on function public.expired_technique_review_videos() to service_role;
revoke execute on function public.mark_technique_review_video_deleted(uuid) from public, anon, authenticated;
grant execute on function public.mark_technique_review_video_deleted(uuid) to service_role;
