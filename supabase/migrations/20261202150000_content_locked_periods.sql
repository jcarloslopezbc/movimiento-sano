-- Content of blocks a student has not bought or unlocked stays closed (odd/tasks/e2-sale-periods.md
-- S3, L6 A1): a routine is readable when an unlocked block of the caller uses it, and a video when
-- it belongs to an unlocked day, to the exercise catalog (demos) or to the library. The catalog
-- and the library stay shared with any active enrollment (odd/tasks/e2-content.md S3).

create function public.workout_template_unlocked(template uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.block_templates bt
    where bt.workout_template_id = template
      and public.block_unlocked((select auth.uid()), bt.block_id)
  );
$$;

create function public.video_readable(video uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.workout_days d where d.video_id = video and public.workout_day_unlocked(d.id))
    or (
      public.has_active_enrollment(null)
      and (
        exists (select 1 from public.exercises e where e.demo_video_id = video)
        or exists (select 1 from public.library_items l where l.video_id = video)
      )
    );
$$;

drop policy "workout_templates: enrolled students read" on public.workout_templates;
create policy "workout_templates: students read routines of unlocked blocks" on public.workout_templates
  for select to authenticated using (public.workout_template_unlocked(id));

drop policy "videos: students with an active enrollment read" on public.videos;
create policy "videos: students read videos of unlocked days, demos and the library" on public.videos
  for select to authenticated using (public.video_readable(id));

revoke execute on function public.workout_template_unlocked(uuid) from public, anon;
grant execute on function public.workout_template_unlocked(uuid) to authenticated;
revoke execute on function public.video_readable(uuid) from public, anon;
grant execute on function public.video_readable(uuid) to authenticated;
