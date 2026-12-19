-- Welcome unread (odd/tasks/e23-welcome-unread.md S3, S4): Today highlights the program welcome until
-- the student opens it, and again when the welcome changes after that. Additive only: a new column
-- stamped by triggers and a new table of her reads; no existing data changes.

alter table public.programs add column welcome_updated_at timestamptz;

comment on column public.programs.welcome_updated_at is
  'Last change to the welcome text, video or equipment (E23 S4); null until the welcome is edited after this column exists.';

-- Text or video changed on the program row.
create function public.stamp_program_welcome()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.welcome_md is distinct from old.welcome_md or new.welcome_video_id is distinct from old.welcome_video_id then
    new.welcome_updated_at := now();
  end if;
  return new;
end;
$$;

create trigger stamp_program_welcome before update on public.programs
  for each row execute function public.stamp_program_welcome();

-- Equipment added, edited or removed. Runs as the staff member who edited it (staff manage programs).
create function public.stamp_program_equipment()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  update public.programs set welcome_updated_at = now() where id = coalesce(new.program_id, old.program_id);
  return null;
end;
$$;

create trigger stamp_program_equipment after insert or update or delete on public.program_equipment
  for each row execute function public.stamp_program_equipment();

create table public.program_welcome_reads (
  user_id uuid not null references auth.users (id) on delete cascade,
  program_id uuid not null references public.programs (id) on delete cascade,
  seen_at timestamptz not null default now(),
  primary key (user_id, program_id)
);

comment on table public.program_welcome_reads is 'When a student last opened the welcome of a program (E23 S3).';

-- The time is always the server's, whatever the client sends.
create function public.stamp_welcome_read()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.seen_at := now();
  return new;
end;
$$;

create trigger stamp_welcome_read before insert or update on public.program_welcome_reads
  for each row execute function public.stamp_welcome_read();

alter table public.program_welcome_reads enable row level security;
revoke all on public.program_welcome_reads from anon, authenticated;
grant select, insert, update on public.program_welcome_reads to authenticated;
create policy "program_welcome_reads: own select" on public.program_welcome_reads
  for select to authenticated using (user_id = (select auth.uid()));
create policy "program_welcome_reads: own insert" on public.program_welcome_reads
  for insert to authenticated with check (user_id = (select auth.uid()) and public.has_active_enrollment(program_id));
create policy "program_welcome_reads: own update" on public.program_welcome_reads
  for update to authenticated using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and public.has_active_enrollment(program_id));
