-- A routine can serve every level (odd/tasks/routine-all-levels.md S1): null means all levels, as
-- in library_items.level. Students get the routines of their level and those for every level; the
-- app prefers one of their level when an environment has both.
alter table public.workout_templates alter column level drop not null;

comment on column public.workout_templates.level is 'Training level the routine is for; null: every level.';
