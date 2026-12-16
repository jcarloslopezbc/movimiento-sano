-- E21 contract (odd/tasks/e21-week-by-completion.md S7, L15): weeks open by completion and the student's
-- block and week are stored (`program_positions`, migration 20261215120000). Nothing reads the calendar
-- drip any more: drop the coach's override column, the drip functions and the one-time backfill.
-- Safe: no function, view or policy depends on them, and staging runs the code that never reads them.
drop function public.seed_program_positions();
drop function public.enrollment_position(date, integer, integer, integer, date, integer);
drop function public.enrollment_current_block(date, integer, date);
alter table public.enrollments drop column unlock_offset;
