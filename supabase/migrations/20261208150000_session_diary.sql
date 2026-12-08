-- Post-session diary (odd/tasks/e14-wix-parity.md S3), after the coach's "bitácora" columns
-- "Cómo me senti", "En lo que tengo que mejorar" and "RPE": she writes it on her own sessions
-- (the existing "students update their own" policy), staff read it with every session.

alter table public.workout_sessions
  add column feeling text check (char_length(feeling) <= 1000),
  add column to_improve text check (char_length(to_improve) <= 1000),
  add column session_rpe numeric(3, 1) check (session_rpe between 1 and 10);

comment on column public.workout_sessions.feeling is 'Diary: how she felt in the session (E14 S3).';
comment on column public.workout_sessions.to_improve is 'Diary: what she has to improve (E14 S3).';
comment on column public.workout_sessions.session_rpe is 'Diary: effort of the whole session, RPE 1-10 (E14 S3).';

grant update (feeling, to_improve, session_rpe) on public.workout_sessions to authenticated;
