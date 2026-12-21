import type { DayExercise } from "@/features/program/domain/day-exercise";

import type { BlockRule, ExerciseSession, Suggestion } from "@/features/progression/domain/progression";

import type { SessionDiaryRecord } from "./session-diary";
import type { Position } from "./today";

// What the Today screen shows (odd/tasks/e5-workout-session.md S1, S2, S6).

export type Video = { provider: "bunny" | "youtube" | "loom"; providerId: string; libraryId: string | null; title: string };

// The enrollment the app shows and where she is in its program (odd/tasks/e21-week-by-completion.md S2):
// the position is stored in the database (`program_position`), never computed from dates; `id` is the
// enrollment that holds her current block, where her sessions and check-ins go.
// `finished`: the enrollment holding her position is closed (odd/tasks/e27-strength-launch.md S7): she reads
// the program, nothing new is logged; `byProgress`: the program is sold by progress, so finishing is possible.
export type ActiveEnrollment = {
  id: string;
  programId: string;
  programTitle: string;
  startsOn: string;
  blockCount: number;
  weeksPerBlock: number;
  position: Position | null;
  finished?: boolean;
  byProgress?: boolean;
};

// What she finished in a program sold by progress: the whole program or the blocks she bought.
export type FinishedProgram = { scope: "program" | "blocks"; firstBlock: number; lastBlock: number; canBuyMore: boolean };
export type Environment = "gym" | "home";
export type Profile = { environment: Environment; level: "basic" | "intermediate" | "advanced" };
export type Routine = { templateId: string; title: string; weekOffset: number };
// A routine of the block for one environment (odd/tasks/e14-wix-parity.md S1): `home` is the
// follow-along video (home or the gym's functional area), `gym` the machines version.
export type RoutineVersion = Routine & { environment: Environment };
export type DaySummary = { id: string; dayIndex: number; title: string; video: Video | null };
export type TodayExercise = DayExercise & { demoVideo: Video | null };

// One set as she logged it (odd/tasks/e5-workout-session.md S3): weight, reps or seconds, optional RPE.
export type SetValues = { weightKg: number | null; reps: number | null; durationS: number | null; rpe: number | null };
export type LoggedSet = SetValues & { clientId: string; dayExerciseId: string; setIndex: number };
export type OpenSession = { id: string; clientId: string };
// The exercise with the sets she already logged in the day's open session, and her latest values
// for the same exercise in any other session (prefill).
// `suggestion` is the progression engine's one-line advice (odd/tasks/e6-progression.md S4, S5): null
// without history. It never changes the prescription or the prefill.
export type LoggedExercise = TodayExercise & { loggedSets: LoggedSet[]; prefill: SetValues | null; suggestion: Suggestion | null };

// What the progression engine reads of her block (the position comes from her clock).
export type BlockProgression = Omit<BlockRule, "position">;
export type { ExerciseSession };

export type Today =
  | { status: "no_enrollment" }
  | { status: "not_started"; programTitle: string; startsOn: string }
  | { status: "no_onboarding" }
  | { status: "no_routine"; programTitle: string; blockPosition: number; blockTitle: string | null }
  // Her week, or every version of it, is not published yet (odd/tasks/e27-strength-launch.md S6).
  | { status: "week_soon"; programTitle: string; blockPosition: number; blockTitle: string | null; weekInBlock: number }
  | {
      status: "ready";
      programTitle: string;
      blockPosition: number;
      blockTitle: string;
      weekInBlock: number;
      routineTitle: string;
      // The version shown and the versions that have this day, her onboarding environment first
      // (odd/tasks/e14-wix-parity.md S1); one entry means there is nothing to switch to.
      environment: Environment;
      versions: Environment[];
      // Her onboarding environment's version exists but is not published: Today says so and shows
      // `environment` instead of choosing silently (S6).
      unpublishedVersion?: Environment;
      // The days of the week across every version, by day index.
      days: DaySummary[];
      // The last day once every day of the routine week is completed.
      nextDayIndex: number;
      completedDays: number[];
      day: DaySummary;
      session: OpenSession | null;
      exercises: LoggedExercise[];
      // The diary of the day once completed (odd/tasks/e14-wix-parity.md S3); null while pending or unwritten.
      diary: SessionDiaryRecord | null;
      // Her program is finished (odd/tasks/e27-strength-launch.md S7): the routine is shown without inputs.
      finished?: FinishedProgram;
    };
