-- Onboarding answers (docs/technical-spec.md §4.2, §10; odd/tasks/e4-onboarding.md S2, S4).
-- One row per student, written once after her first purchase. Health answers are sensitive
-- personal data (LFPDPPP): only she and staff read them, and nobody edits them through the API.

create type public.onboarding_goal as enum ('strength', 'muscle_gain', 'fat_loss', 'recomposition');
create type public.postpartum_status as enum ('no', 'under_6_months', 'over_6_months');

create table public.onboarding_answers (
  user_id uuid primary key references auth.users (id) on delete cascade,
  goal public.onboarding_goal not null,
  environment public.training_environment not null,
  level public.training_level not null,
  postpartum_status public.postpartum_status not null,
  -- The library's condition tags (`library_items.conditions`), so later epics can match them.
  conditions text[] not null default '{}' check (conditions <@ array[
    'Dolor de espalda', 'Dolor lumbar', 'Fascitis plantar', 'Hipercifosis', 'Mano y muñeca',
    'Rodilla', 'SX piramidal', 'Tobillo', 'Valgo de rodilla'
  ]::text[]),
  -- Version of the disclaimer and privacy notice she accepted (the texts are drafts pending
  -- legal review; a later revision must tell who accepted which one).
  legal_version text not null check (length(btrim(legal_version)) > 0),
  -- Stamped by the database: students cannot write these columns.
  health_disclaimer_accepted_at timestamptz not null default now(),
  privacy_accepted_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

comment on table public.onboarding_answers is 'Questionnaire answers and legal acceptances of each student (E4), written once.';

alter table public.onboarding_answers enable row level security;
revoke all on public.onboarding_answers from anon, authenticated;
grant select on public.onboarding_answers to authenticated;
grant insert (user_id, goal, environment, level, postpartum_status, conditions, legal_version)
  on public.onboarding_answers to authenticated;

create policy "onboarding_answers: own row, or staff reads all"
  on public.onboarding_answers for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_staff()));

create policy "onboarding_answers: students write their own"
  on public.onboarding_answers for insert to authenticated
  with check (user_id = (select auth.uid()));
