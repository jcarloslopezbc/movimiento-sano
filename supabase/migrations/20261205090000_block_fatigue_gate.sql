-- Per-block weekly-fatigue ceiling for the progression engine (odd/tasks/e6-progression.md S2).
-- Table-level grants and RLS on public.blocks already cover the new column, as for rpe_min/rir_target.
alter table public.blocks
  add column fatigue_gate smallint check (fatigue_gate between 1 and 10);

comment on column public.blocks.fatigue_gate is 'Weekly fatigue ceiling (1-10): above it the progression engine does not suggest progressing. Null = no brake. Editable by the coach.';
