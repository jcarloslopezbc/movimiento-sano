import { ArrowLeftRightIcon, ChevronDownIcon, DumbbellIcon, GaugeIcon, Link2Icon, MonitorPlayIcon, NotebookPenIcon, PauseIcon, TimerIcon, TrendingUpIcon, ZapIcon } from "lucide-react";
import Link from "next/link";
import ReactMarkdown from "react-markdown";

import { formatSetsScheme, type GoalTag } from "@/features/program/domain/day-exercise";
import { Badge } from "@/shared/ui/primitives/badge";
import { buttonVariants } from "@/shared/ui/primitives/button";
import { Card, CardContent } from "@/shared/ui/primitives/card";

import { formatIntensity, formatRest } from "../domain/present";
import { showsConcepts } from "../domain/concepts";
import { ConceptsDialog } from "./concepts-dialog";
import { DemoDialog } from "./demo-dialog";
import { DiaryForm } from "./diary-form";
import { OfflineSyncProvider } from "./offline-sync";
import { TodaySnapshotWriter } from "./today-snapshot-writer";
import { Player } from "./player";
import { describeTempo } from "./rest-and-tempo";
import { RestTimerBar, RestTimerProvider } from "./rest-timer";
import { countPlannedSets, savedSetKeys, supersetRails } from "./session-layout";
import { SessionProgressBar, SessionProgressProvider } from "./session-progress";
import { FinishButton, SetRows } from "./set-logger";
import { SyncNotice, SyncStatus } from "./sync-status";
import { MODE_BY_ENVIRONMENT, type TodayPage } from "./today-data";

// The Today screen (odd/tasks/e5-workout-session.md S1-S3), laid out after the Stitch design
// "Entrenamiento de Hoy": sticky header with the session progress, the day video, one card per
// exercise (supersets tied by a rail) and the finish button pinned to the bottom.

function Message({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-3 text-center">
        <h1 className="text-3xl">{title}</h1>
        {children}
      </CardContent>
    </Card>
  );
}

// A member starts or continues the programs of her membership here.
function ProgramsLink() {
  return (
    <Link href="/app/programas" className="font-semibold text-secondary-foreground underline-offset-4 hover:underline">
      Mis programas
    </Link>
  );
}

const DATE = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export function TodayView({ today }: { today: TodayPage }) {
  switch (today.status) {
    case "no_enrollment":
      return (
        <Message title="Aún no tienes un programa">
          <p className="text-muted-foreground">Elige tu programa para empezar a entrenar.</p>
          <Link href="/app/compra" className={buttonVariants({ size: "lg" })}>
            Comprar un programa
          </Link>
          <Link href="/app/programas" className={buttonVariants({ size: "lg", variant: "secondary" })}>
            Mis programas
          </Link>
        </Message>
      );
    case "not_started":
      return (
        <Message title={today.programTitle}>
          <p className="text-muted-foreground">Tu programa empieza el {DATE.format(new Date(`${today.startsOn}T00:00:00Z`))}.</p>
          <ProgramsLink />
        </Message>
      );
    case "no_onboarding":
      return (
        <Message title="Cuéntanos de ti">
          <Link href="/app/onboarding" className={buttonVariants({ size: "lg" })}>
            Contestar el cuestionario
          </Link>
        </Message>
      );
    case "no_routine":
      return (
        <Message title="Tu rutina se está preparando">
          <p className="text-muted-foreground">
            {today.programTitle}, bloque {today.blockPosition}
            {today.blockTitle ? `: ${today.blockTitle}` : ""}. En cuanto tu coach la publique la verás aquí.
          </p>
          <ProgramsLink />
        </Message>
      );
    case "ready":
      return <Workout today={today} />;
  }
}

type Ready = Extract<TodayPage, { status: "ready" }>;
type Exercise = Ready["exercises"][number];

const GOAL_BADGES: Record<GoalTag, { label: string; variant: "default" | "warning" }> = {
  strength: { label: "Fuerza", variant: "default" },
  hypertrophy: { label: "Hipertrofia", variant: "warning" },
};

function Workout({ today }: { today: Ready }) {
  const completed = today.completedDays.includes(today.day.dayIndex);
  const rails = supersetRails(today.exercises);
  return (
    <OfflineSyncProvider userId={today.userId}>
    <TodaySnapshotWriter userId={today.userId} modo={MODE_BY_ENVIRONMENT[today.environment]} />
    <SessionProgressProvider total={completed ? 0 : countPlannedSets(today.exercises)} savedKeys={savedSetKeys(today.exercises)}>
      <RestTimerProvider>
        <div className="flex flex-col gap-4">
          <header className="sticky top-0 z-20 -mx-4 flex flex-col gap-1 border-b bg-background/95 px-4 pt-4 pb-3 backdrop-blur">
            <div className="flex items-center justify-between gap-2">
              <p className="eyebrow">
                Bloque {today.blockPosition} · Semana {today.weekInBlock} · Día {today.day.dayIndex}
              </p>
              {completed ? null : <SyncStatus />}
            </div>
            <h1 className="text-[1.75rem]">{today.day.title}</h1>
            <p className="text-sm text-muted-foreground">
              {today.blockTitle} · {today.routineTitle}
            </p>
            <p className="text-sm text-muted-foreground">
              {today.programTitle} ·{" "}
              <ProgramsLink />
            </p>
            <SessionProgressBar />
          </header>

          <nav aria-label="Días de la semana" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
            {today.days.map((day) => {
              const current = day.dayIndex === today.day.dayIndex;
              return (
                <Link
                  key={day.dayIndex}
                  href={`/app?dia=${day.dayIndex}&modo=${MODE_BY_ENVIRONMENT[today.environment]}`}
                  aria-current={current ? "page" : undefined}
                  className={buttonVariants({ size: "touch", variant: current ? "default" : "outline", className: "rounded-full" })}
                >
                  Día {day.dayIndex}
                  {today.completedDays.includes(day.dayIndex) ? " · Completado" : day.dayIndex === today.nextDayIndex ? " · hoy" : ""}
                </Link>
              );
            })}
          </nav>

          <VersionSwitch today={today} />

          {completed ? null : <SyncNotice />}

        {completed ? <p className="rounded-xl bg-success p-3 text-sm font-semibold text-success-foreground">Completado. ¡Buen trabajo!</p> : null}

          {completed && today.diary ? <DiaryForm diary={today.diary} /> : null}

          {today.day.video ? (
            <section aria-label="Video de la sesión">
              <details open className="group overflow-hidden rounded-2xl bg-card shadow-card ring-1 ring-border">
                <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-secondary text-secondary-foreground">
                      <MonitorPlayIcon aria-hidden="true" className="size-4.5" />
                    </span>
                    <span className="min-w-0">
                      <span className="block font-display font-bold">Video de la sesión</span>
                      <span className="block truncate text-xs text-muted-foreground">{today.day.video.title}</span>
                    </span>
                  </span>
                  <ChevronDownIcon aria-hidden="true" className="size-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
                </summary>
                <div className="px-4 pb-4">
                  <Player video={today.day.video} />
                </div>
              </details>
            </section>
          ) : null}

          {showsConcepts(today.exercises) ? <ConceptsDialog /> : null}

          <ol aria-label="Ejercicios" className="flex flex-col gap-4">
            {today.exercises.map((exercise, index) => {
              const rail = rails[index] ?? { group: null, first: false };
              return (
                <li key={exercise.id} className={rail.group ? "flex flex-col gap-2 border-l-4 border-primary pl-3" : "flex flex-col"}>
                  {rail.first ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge>
                        <Link2Icon aria-hidden="true" />
                        Superserie {rail.group}
                      </Badge>
                      <span className="text-xs text-muted-foreground">Alterna los ejercicios antes de descansar</span>
                    </div>
                  ) : null}
                  <ExerciseCard exercise={exercise} today={today} completed={completed} />
                </li>
              );
            })}
          </ol>

          {completed ? null : (
            <div className="sticky bottom-(--student-nav-height) z-20 -mx-4 flex flex-col gap-2.5 border-t bg-card/95 px-4 py-3 shadow-raised backdrop-blur">
              <RestTimerBar />
              <FinishButton
                dayId={today.day.id}
                sessionClientId={today.sessionClientId}
                completedHref={`/app?dia=${today.day.dayIndex}&modo=${MODE_BY_ENVIRONMENT[today.environment]}`}
              />
            </div>
          )}
        </div>
      </RestTimerProvider>
    </SessionProgressProvider>
    </OfflineSyncProvider>
  );
}

// odd/tasks/e14-wix-parity.md S1: the same day as the follow-along video (home or the gym's
// functional area) or with machines; shown only when the day has both versions.
const VERSION_LABELS: Record<Ready["environment"], string> = { home: "Rutina Casa", gym: "Rutina Gimnasio" };

function VersionSwitch({ today }: { today: Ready }) {
  if (today.versions.length < 2) return null;
  return (
    <nav aria-label="Versión del entrenamiento" className="grid grid-cols-2 gap-1 rounded-full bg-muted p-1">
      {today.versions.map((environment) => {
        const current = environment === today.environment;
        return (
          <Link
            key={environment}
            href={`/app?dia=${today.day.dayIndex}&modo=${MODE_BY_ENVIRONMENT[environment]}`}
            aria-current={current ? "page" : undefined}
            className={buttonVariants({ size: "touch", variant: current ? "default" : "ghost", className: "rounded-full" })}
          >
            {VERSION_LABELS[environment]}
          </Link>
        );
      })}
    </nav>
  );
}

function Prescription({ exercise }: { exercise: Exercise }) {
  const scheme = formatSetsScheme(exercise.setsScheme);
  const chips = [
    { icon: DumbbellIcon, text: scheme || null },
    { icon: ZapIcon, text: formatIntensity(exercise) },
    { icon: TimerIcon, text: formatRest(exercise) },
    { icon: GaugeIcon, text: exercise.tempo ? `Tempo ${exercise.tempo}` : null },
  ].filter((chip): chip is { icon: typeof DumbbellIcon; text: string } => chip.text !== null);
  if (chips.length === 0) return null;
  const tempoCue = exercise.tempo ? describeTempo(exercise.tempo) : null;
  // Not a list: the exercise list is read by its items, and the chips are one line of text.
  return (
    <div className="flex flex-col gap-1.5">
      <p className="flex flex-wrap gap-1.5">
        {chips.map(({ icon: Icon, text }) => (
          <Badge key={text} variant="muted" shape="chip">
            <Icon aria-hidden="true" />
            {text}
          </Badge>
        ))}
      </p>
      {tempoCue ? (
        <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
          <GaugeIcon aria-hidden="true" className="mt-px size-3.5 shrink-0" />
          <span>
            <span className="sr-only">Tempo: </span>
            {tempoCue}
          </span>
        </p>
      ) : null}
    </div>
  );
}

const SUGGESTION_LABELS = {
  hold: "Mantén",
  add_reps: "Sube repeticiones",
  add_load: "Sube la carga",
  add_set: "Suma una serie",
  improve_tempo: "Mejora el tempo",
} as const;

// The engine's advice for this exercise (odd/tasks/e6-progression.md S4): a hint only, the
// prescription and the prefilled sets stay as they are. Nothing without history (S5).
function SuggestionLine({ suggestion }: { suggestion: NonNullable<Exercise["suggestion"]> }) {
  const Icon = suggestion.action === "hold" ? PauseIcon : TrendingUpIcon;
  return (
    <p className="flex items-start gap-2 rounded-lg bg-secondary/40 px-3 py-2 text-sm ring-1 ring-border" data-testid="progression-suggestion">
      <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-secondary-foreground" />
      <span>
        <strong className="font-display">Sugerencia: {SUGGESTION_LABELS[suggestion.action]}.</strong> <span className="text-muted-foreground">{suggestion.reason}</span>
      </span>
    </p>
  );
}

const DISCLOSURE = "group rounded-lg bg-muted ring-1 ring-border";
const DISCLOSURE_SUMMARY =
  "flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3.5 py-2.5 font-display text-sm font-bold [&::-webkit-details-marker]:hidden";

function ExerciseCard({ exercise, today, completed }: { exercise: Exercise; today: Ready; completed: boolean }) {
  const goal = exercise.goalTag ? GOAL_BADGES[exercise.goalTag] : null;
  return (
    <Card className="gap-3 p-4">
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          {goal ? <Badge variant={goal.variant}>{goal.label}</Badge> : null}
          <span className="text-xs text-muted-foreground">Ejercicio {exercise.position}</span>
        </div>
        <h2 className="text-lg">{exercise.exerciseName}</h2>
      </div>

      {exercise.demoVideo || exercise.alternativeExerciseName ? (
        <div className="flex flex-wrap items-start gap-2">
          {exercise.demoVideo ? <DemoDialog exerciseName={exercise.exerciseName} video={exercise.demoVideo} /> : null}
          {exercise.alternativeExerciseName ? (
            <details className="group open:basis-full">
              <summary className={buttonVariants({ variant: "outline", size: "touch", className: "list-none text-secondary-foreground [&::-webkit-details-marker]:hidden" })}>
                <ArrowLeftRightIcon aria-hidden="true" data-icon="inline-start" />
                Alternativa
              </summary>
              <p className="mt-2 text-sm text-muted-foreground">
                Si no tienes el equipo, haz: <strong className="text-foreground">{exercise.alternativeExerciseName}</strong>
              </p>
            </details>
          ) : null}
        </div>
      ) : null}

      <Prescription exercise={exercise} />

      {exercise.suggestion ? <SuggestionLine suggestion={exercise.suggestion} /> : null}

      {exercise.notesMd ? (
        <details className={DISCLOSURE}>
          <summary className={DISCLOSURE_SUMMARY}>
            <span className="flex items-center gap-2">
              <NotebookPenIcon aria-hidden="true" className="size-4.5 text-secondary-foreground" />
              Nota de la coach
            </span>
            <ChevronDownIcon aria-hidden="true" className="size-5 text-muted-foreground transition-transform group-open:rotate-180" />
          </summary>
          <div className="px-3.5 pt-1 pb-3 text-sm text-muted-foreground">
            <ReactMarkdown>{exercise.notesMd}</ReactMarkdown>
          </div>
        </details>
      ) : null}

      {completed ? null : (
        <SetRows
          dayId={today.day.id}
          sessionClientId={today.sessionClientId}
          dayExerciseId={exercise.id}
          scheme={exercise.setsScheme}
          logged={exercise.loggedSets}
          prefill={exercise.prefill}
          restSeconds={exercise.restSeconds}
        />
      )}
    </Card>
  );
}
