import type { DayExercise } from "@/features/program/domain/day-exercise";

import type { EnrollmentClock } from "./today";

// What the Today screen shows (odd/tasks/e5-workout-session.md S1, S2, S6).

export type Video = { provider: "bunny" | "youtube" | "loom"; providerId: string; libraryId: string | null; title: string };

export type ActiveEnrollment = EnrollmentClock & { programId: string; programTitle: string };
export type Profile = { environment: "gym" | "home"; level: "basic" | "intermediate" | "advanced" };
export type Routine = { templateId: string; title: string; weekOffset: number };
export type DaySummary = { id: string; dayIndex: number; title: string; video: Video | null };
export type TodayExercise = DayExercise & { demoVideo: Video | null };

export type Today =
  | { status: "no_enrollment" }
  | { status: "not_started"; programTitle: string; startsOn: string }
  | { status: "no_onboarding" }
  | { status: "no_routine"; programTitle: string; blockPosition: number; blockTitle: string | null }
  | {
      status: "ready";
      programTitle: string;
      blockPosition: number;
      blockTitle: string;
      weekInBlock: number;
      routineTitle: string;
      days: DaySummary[];
      nextDayIndex: number;
      day: DaySummary;
      exercises: TodayExercise[];
    };
