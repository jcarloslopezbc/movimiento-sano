-- A block maps only to routines of its own program (docs/technical-spec.md §4.1 block_templates;
-- odd/tasks/e2-content.md T3b). Foreign keys cannot compare two parents, so triggers do: on the
-- mapping itself, and on blocks and routines that would move to another program while mapped.

create function public.block_templates_check_program()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- FOR SHARE: a concurrent move of the block or routine to another program waits for this
  -- transaction (and its own trigger then sees the mapping), so the check cannot be raced.
  if (select program_id from public.blocks where id = new.block_id for share)
     is distinct from (select program_id from public.workout_templates where id = new.workout_template_id for share) then
    raise exception 'a block maps only to a routine of its own program' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger block_templates_check_program
  before insert or update of block_id, workout_template_id on public.block_templates
  for each row execute function public.block_templates_check_program();

create function public.workout_templates_keep_program()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.program_id is distinct from old.program_id
     and exists (select 1 from public.block_templates where workout_template_id = new.id) then
    raise exception 'a routine with mapped blocks cannot move to another program' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger workout_templates_keep_program
  before update of program_id on public.workout_templates
  for each row execute function public.workout_templates_keep_program();

create function public.blocks_keep_program()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.program_id is distinct from old.program_id
     and exists (select 1 from public.block_templates where block_id = new.id) then
    raise exception 'a block mapped to routines cannot move to another program' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger blocks_keep_program
  before update of program_id on public.blocks
  for each row execute function public.blocks_keep_program();

revoke execute on function public.block_templates_check_program() from public, anon, authenticated;
revoke execute on function public.workout_templates_keep_program() from public, anon, authenticated;
revoke execute on function public.blocks_keep_program() from public, anon, authenticated;
