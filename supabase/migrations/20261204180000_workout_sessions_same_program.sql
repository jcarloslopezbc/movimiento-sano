-- A workout session pairs an enrollment of hers with a day of the same program
-- (odd/tasks/e5-workout-session.md S3, T2 verification L8). Before, the policies only checked that
-- the enrollment was hers and the day unlocked, so a student with two programs could file a day of
-- one program under the other's enrollment.

create function public.session_enrollment_matches_day(enrollment uuid, day uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1
    from public.enrollments e
    join public.workout_days d on d.id = day
    join public.workout_templates t on t.id = d.workout_template_id
    where e.id = enrollment and e.user_id = (select auth.uid()) and e.program_id = t.program_id
  );
$$;

revoke execute on function public.session_enrollment_matches_day(uuid, uuid) from public, anon;
grant execute on function public.session_enrollment_matches_day(uuid, uuid) to authenticated;

alter policy "workout_sessions: students open their own" on public.workout_sessions
  with check (
    user_id = (select auth.uid())
    and public.session_enrollment_matches_day(enrollment_id, workout_day_id)
    and (select public.workout_day_unlocked(workout_day_id))
  );

alter policy "workout_sessions: students update their own" on public.workout_sessions
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and public.session_enrollment_matches_day(enrollment_id, workout_day_id)
    and (select public.workout_day_unlocked(workout_day_id))
  );
