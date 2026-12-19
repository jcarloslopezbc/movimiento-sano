-- The side mark of an exercise's reps, shown after its sets: "10×3 por pierna" (Laura's 2027 program).
-- Additive only: existing exercises have no mark.

create type public.per_side as enum ('side', 'leg', 'arm');

alter table public.day_exercises
  add column per_side public.per_side;

comment on column public.day_exercises.per_side is 'The sets count per side, per leg or per arm ("10×3 por pierna"); null when they do not.';
