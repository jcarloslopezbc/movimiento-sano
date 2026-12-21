-- A session's block and week must be ones its routine day belongs to (odd/tasks/e27-strength-launch.md S7,
-- verifier note L16). Before, `block_position` and `week` were not tied to the day, so a client could file a
-- day of one block under another block's number and log into a block outside what is open for her (for
-- instance one she already finished). Same mapping as `workout_day_unlocked`: block week w is routine week
-- `block_templates.week_offset + w` of each routine mapped to the block.
create function public.session_day_in_block(day uuid, block_position integer, week integer)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.workout_days d
    join public.workout_templates t on t.id = d.workout_template_id
    join public.block_templates bt on bt.workout_template_id = d.workout_template_id
    join public.blocks b on b.id = bt.block_id and b.program_id = t.program_id
    where d.id = day
      and b.position = block_position
      and d.week_from <= bt.week_offset + week
      and d.week_to >= bt.week_offset + week
  );
$$;

revoke execute on function public.session_day_in_block(uuid, integer, integer) from public, anon;
grant execute on function public.session_day_in_block(uuid, integer, integer) to authenticated;

-- Policies of 20261221160000 plus the rule.
alter policy "workout_sessions: students open their own" on public.workout_sessions
  with check (
    user_id = (select auth.uid())
    and public.session_enrollment_matches_day(enrollment_id, workout_day_id)
    and public.session_day_in_block(workout_day_id, block_position, week)
    and public.enrollment_can_log(enrollment_id, block_position)
    and (select public.workout_day_unlocked(workout_day_id))
  );

alter policy "workout_sessions: students update their own" on public.workout_sessions
  using (user_id = (select auth.uid()) and public.enrollment_can_log(enrollment_id, block_position))
  with check (
    user_id = (select auth.uid())
    and public.session_enrollment_matches_day(enrollment_id, workout_day_id)
    and public.session_day_in_block(workout_day_id, block_position, week)
    and public.enrollment_can_log(enrollment_id, block_position)
    and (select public.workout_day_unlocked(workout_day_id))
  );
