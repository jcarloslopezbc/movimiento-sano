-- Routine standard (odd/tasks/e2-routine-standard.md S1-S4). Additive only: no stored row changes.
-- `sets_scheme` groups may now also be `{reps, reps_max, count}` (a rep range), `{reps: "max", count}`
-- (max reps), `{seconds, seconds_max?, count}` or `{minutes, minutes_max?, count}`, each with an
-- optional `load_hint`; existing `{reps, count, load_hint?}` groups keep their meaning.

alter table public.day_exercises
  add column intensity_value_max numeric(5, 1),
  add column rest_seconds_max integer,
  add column alternative_exercise_id uuid references public.exercises (id) on delete set null,
  add constraint day_exercises_intensity_range
    check (intensity_value_max is null or (intensity_value is not null and intensity_value_max > intensity_value)),
  add constraint day_exercises_rest_range
    check (rest_seconds_max is null or (rest_seconds is not null and rest_seconds_max > rest_seconds)),
  add constraint day_exercises_alternative_differs
    check (alternative_exercise_id is distinct from exercise_id);

create index day_exercises_alternative_exercise_id_idx on public.day_exercises (alternative_exercise_id);

comment on column public.day_exercises.intensity_value_max is 'Upper end of an intensity range (RPE 9-10); null for a single value.';
comment on column public.day_exercises.rest_seconds_max is 'Upper end of a rest range (2 to 5 minutes); null for a single value.';
comment on column public.day_exercises.alternative_exercise_id is 'Optional exercise that may replace this one ("con barra o en máquina").';

alter table public.workout_templates add column progression_md text;

comment on column public.workout_templates.progression_md is 'How the routine progresses week by week (Markdown).';
