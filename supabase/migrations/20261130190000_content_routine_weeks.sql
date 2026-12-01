-- Days and mapped blocks stay inside their routine's weeks (docs/technical-spec.md §4.1;
-- odd/tasks/e2-content.md T3b). The CMS checks this too, but only storage can do it without a
-- race: each check locks the routine row, so a concurrent change of its length waits.
-- Own SQLSTATEs let the app tell these refusals apart from table check constraints:
--   RT001  a block maps only to a routine of its own program
--   RT002  a day or a mapped block falls outside the routine's weeks

create or replace function public.block_templates_check_program()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  routine record;
begin
  -- FOR SHARE: a concurrent move of the block or routine to another program, or a change of
  -- the routine's length, waits for this transaction, so the checks cannot be raced.
  select program_id, cover_weeks into routine
    from public.workout_templates where id = new.workout_template_id for share;
  if (select program_id from public.blocks where id = new.block_id for share)
     is distinct from routine.program_id then
    raise exception 'a block maps only to a routine of its own program' using errcode = 'RT001';
  end if;
  if new.week_offset + 4 > routine.cover_weeks then
    raise exception 'a mapped block falls outside the routine''s weeks' using errcode = 'RT002';
  end if;
  return new;
end;
$$;

drop trigger block_templates_check_program on public.block_templates;
create trigger block_templates_check_program
  before insert or update of block_id, workout_template_id, week_offset on public.block_templates
  for each row execute function public.block_templates_check_program();

create function public.workout_days_check_weeks()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.week_to > (select cover_weeks from public.workout_templates where id = new.workout_template_id for share) then
    raise exception 'a day falls outside the routine''s weeks' using errcode = 'RT002';
  end if;
  return new;
end;
$$;

create trigger workout_days_check_weeks
  before insert or update of week_from, week_to, workout_template_id on public.workout_days
  for each row execute function public.workout_days_check_weeks();

-- The routine row is locked before this runs, so days and mappings saved concurrently have
-- either committed (and are seen here) or wait and then see the new length.
create function public.workout_templates_keep_weeks()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (select 1 from public.workout_days where workout_template_id = new.id and week_to > new.cover_weeks)
     or exists (select 1 from public.block_templates where workout_template_id = new.id and week_offset + 4 > new.cover_weeks) then
    raise exception 'a routine cannot end before its days and mapped blocks' using errcode = 'RT002';
  end if;
  return new;
end;
$$;

create trigger workout_templates_keep_weeks
  before update of cover_weeks on public.workout_templates
  for each row execute function public.workout_templates_keep_weeks();

revoke execute on function public.block_templates_check_program() from public, anon, authenticated;
revoke execute on function public.workout_days_check_weeks() from public, anon, authenticated;
revoke execute on function public.workout_templates_keep_weeks() from public, anon, authenticated;
