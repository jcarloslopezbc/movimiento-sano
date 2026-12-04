# Onboarding

The questionnaire a student answers once after her first purchase (`odd/tasks/e4-onboarding.md`, spec §4.2, §10): goal, where she trains, level, postpartum status and optional conditions, plus the health disclaimer and the privacy notice she must accept.

- `domain/questionnaire.ts`: the options (labels in Spanish), `CONDITIONS` (the library's condition tags), `LEGAL_VERSION`, `parseOnboardingAnswers` (one Spanish message per field) and `needsOnboarding` (a student with any enrollment and no answers; never staff).
- `application/`: `OnboardingRepository` port and `submitOnboarding` (answering twice counts as done).
- `infrastructure/supabase-onboarding-repository.ts`: student client; reads whether she has an enrollment and answers, inserts her answers. Table `onboarding_answers` (migration `20261204160000`): one row per student, written once, readable by her and staff; the acceptance stamps are set by the database.
- `ui/`: `requireOnboarded()` (call it in each student page except `/app/compra/**` and the onboarding itself; it sends her to `/app/onboarding` while due), `isOnboardingDue()`, `submitOnboardingAction`, `OnboardingForm`, and `legal-texts.tsx`.
- Pages: `/app/onboarding` (redirects to `/app` when nothing is due) and the public `/aviso-de-privacidad`.

The disclaimer and privacy notice in `ui/legal-texts.tsx` are standard drafts pending legal review; bracketed fields (responsible party, address, contact email) are for the client. When either text changes, change `LEGAL_VERSION` so each row tells which version was accepted.
