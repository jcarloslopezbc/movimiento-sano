import Link from "next/link";
import ReactMarkdown from "react-markdown";

import { formatSetsScheme } from "@/features/program/domain/day-exercise";
import { buttonVariants } from "@/shared/ui/primitives/button";

import { formatIntensity, formatRest } from "../domain/present";
import { FinishButton, SetRows } from "./set-logger";
import type { PlayableVideo, TodayPage } from "./today-data";

// The Today screen (odd/tasks/e5-workout-session.md S1, S2): the day video when the day has one
// (home routines: always), then the exercises in order, each with its demo.

function Player({ video, lazy }: { video: PlayableVideo; lazy?: boolean }) {
  return (
    <div className="aspect-video w-full overflow-hidden rounded-xl bg-foreground/5">
      <iframe
        src={video.url}
        title={video.title}
        loading={lazy ? "lazy" : "eager"}
        allow="accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture; fullscreen"
        allowFullScreen
        className="size-full border-0"
      />
    </div>
  );
}

function Message({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3 text-center">
      <h1 className="text-3xl">{title}</h1>
      {children}
    </div>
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
        </Message>
      );
    case "not_started":
      return (
        <Message title={today.programTitle}>
          <p className="text-muted-foreground">Tu programa empieza el {DATE.format(new Date(`${today.startsOn}T00:00:00Z`))}.</p>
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
        </Message>
      );
    case "ready":
      return <Workout today={today} />;
  }
}

function Workout({ today }: { today: Extract<TodayPage, { status: "ready" }> }) {
  const completed = today.completedDays.includes(today.day.dayIndex);
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <p className="eyebrow">
          Bloque {today.blockPosition} · Semana {today.weekInBlock} · Día {today.day.dayIndex}
        </p>
        <h1 className="text-3xl">{today.day.title}</h1>
        <p className="text-muted-foreground">
          {today.blockTitle} · {today.routineTitle}
        </p>
      </div>

      <nav aria-label="Días de la semana" className="flex flex-wrap gap-2">
        {today.days.map((day) => (
          <Link
            key={day.dayIndex}
            href={`/app?dia=${day.dayIndex}`}
            aria-current={day.dayIndex === today.day.dayIndex ? "page" : undefined}
            className={buttonVariants({ size: "sm", variant: day.dayIndex === today.day.dayIndex ? "default" : "outline" })}
          >
            Día {day.dayIndex}
            {today.completedDays.includes(day.dayIndex) ? " · Completado" : day.dayIndex === today.nextDayIndex ? " · hoy" : ""}
          </Link>
        ))}
      </nav>

      {completed ? <p className="rounded-xl bg-muted p-3 text-sm font-semibold text-brand-dark">Completado. ¡Buen trabajo!</p> : null}

      {today.day.video ? <Player video={today.day.video} /> : null}

      <ol aria-label="Ejercicios" className="flex flex-col gap-4">
        {today.exercises.map((exercise) => {
          const details = [formatSetsScheme(exercise.setsScheme), formatIntensity(exercise), formatRest(exercise), exercise.tempo ? `Tempo ${exercise.tempo}` : null].filter(
            (part): part is string => Boolean(part),
          );
          return (
            <li key={exercise.id} className="flex flex-col gap-2 rounded-xl border-2 border-border p-4">
              <h2 className="text-lg font-bold">
                {exercise.position}. {exercise.exerciseName}
                {exercise.supersetGroup ? <span className="ml-2 text-sm font-semibold text-brand-dark">Superserie {exercise.supersetGroup}</span> : null}
              </h2>
              {details.length > 0 ? <p>{details.join(" · ")}</p> : null}
              {exercise.alternativeExerciseName ? <p className="text-sm text-muted-foreground">O bien: {exercise.alternativeExerciseName}</p> : null}
              {exercise.notesMd ? (
                <div className="text-sm text-muted-foreground">
                  <ReactMarkdown>{exercise.notesMd}</ReactMarkdown>
                </div>
              ) : null}
              {exercise.demoVideo ? (
                <details>
                  <summary className="cursor-pointer text-sm font-semibold text-brand-dark">Ver demostración</summary>
                  <div className="mt-2">
                    <Player video={exercise.demoVideo} lazy />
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
                />
              )}
            </li>
          );
        })}
      </ol>

      {completed ? null : <FinishButton dayId={today.day.id} sessionClientId={today.sessionClientId} />}
    </div>
  );
}
