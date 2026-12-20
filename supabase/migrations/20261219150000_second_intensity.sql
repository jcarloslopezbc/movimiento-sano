-- A second intensity on another scale for one exercise, shown after the first: "RIR 2 / RPE 7-8"
-- (Laura's 2027 strength program). Additive only: existing rows keep a single intensity.

alter table public.day_exercises
  add column second_intensity_type public.intensity_type,
  add column second_intensity_value numeric(5, 1),
  add column second_intensity_value_max numeric(5, 1),
  add constraint day_exercises_second_intensity_pair
    check ((second_intensity_type is null) = (second_intensity_value is null)),
  add constraint day_exercises_second_intensity_needs_first
    check (second_intensity_type is null or (intensity_type is not null and intensity_value is not null)),
  add constraint day_exercises_second_intensity_other_scale
    check (second_intensity_type is distinct from intensity_type or second_intensity_type is null),
  add constraint day_exercises_second_intensity_range
    check (second_intensity_value_max is null
      or (second_intensity_value is not null and second_intensity_value_max > second_intensity_value));

comment on column public.day_exercises.second_intensity_type is 'Optional second intensity scale, other than intensity_type ("RIR 2 / RPE 7-8").';
comment on column public.day_exercises.second_intensity_value is 'Value of the second intensity; set together with second_intensity_type.';
comment on column public.day_exercises.second_intensity_value_max is 'Upper end of a second intensity range; null for a single value.';
