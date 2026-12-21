import type { SessionDiary, SessionDiaryRecord } from "../domain/session-diary";
import type { Position } from "../domain/today";
import type { ActiveEnrollment, BlockProgression, DaySummary, Environment, ExerciseSession, LoggedSet, OpenSession, Profile, RoutineVersion, SetValues, TodayExercise } from "../domain/workout";

// Storage refused a write for good (a constraint or a permission): sending it again cannot succeed,
// so the phone's queue drops it instead of retrying (S5). Any other write failure is retryable.
export class RefusedWriteError extends Error {
  constructor(what: string, options?: ErrorOptions) {
    super(`Storage refused ${what}`, options);
    this.name = "RefusedWriteError";
  }
}

// Where a session lives: her enrollment, the routine day, and her block and week in the block.
export type SessionKey = { enrollmentId: string; dayId: string; blockPosition: number; week: number };

// What the Today screen and set logging need from storage (Supabase student client in production: RLS hides
// every block, routine, day and video she has not unlocked). Reads throw when storage fails.
export interface WorkoutRepository {
  // Her active enrollment today (the latest started when several); null without one.
  activeEnrollment(userId: string, today: string): Promise<ActiveEnrollment | null>;
  // Her next purchase that has not started yet (odd/tasks/e27-strength-launch.md S4): the earliest start
  // after today; null without one. Only for telling her when it starts: nothing of it is open yet.
  upcomingEnrollment(userId: string, today: string): Promise<{ programTitle: string; startsOn: string } | null>;
  // Her onboarding environment and level; null before she answers.
  profile(userId: string): Promise<Profile | null>;
  // The block at a position of the program; null when she cannot read it.
  block(programId: string, position: number): Promise<{ id: string; title: string } | null>;
  // The block's progression rule and thresholds (incl. `fatigue_gate`); null when she cannot read it.
  blockProgression(blockId: string): Promise<BlockProgression | null>;
  // Every routine of her level the block uses, one per environment (odd/tasks/e14-wix-parity.md S1).
  routinesForBlock(blockId: string, level: Profile["level"]): Promise<RoutineVersion[]>;
  // Whether a block week is published (odd/tasks/e27-strength-launch.md S6); a week with no row is.
  // The database decides it, for the program's block position (the next block cannot be read by id).
  weekPublished(programId: string, blockPosition: number, week: number): Promise<boolean>;
  // The environments of the block's routines of her level that exist but are not published: she is told
  // instead of silently getting another version.
  unpublishedVersions(blockId: string, level: Profile["level"]): Promise<Environment[]>;
  // The days of a routine week, by day index.
  days(templateId: string, week: number): Promise<DaySummary[]>;
  // The exercises of a day in order, with their demo videos.
  exercises(dayId: string): Promise<TodayExercise[]>;
  // Day indexes she completed in a block week (sessions with `completed_at`).
  completedDays(enrollmentId: string, blockPosition: number, week: number): Promise<number[]>;
  // The day's open session (not finished); null when she has not started it.
  openSession(key: SessionKey): Promise<OpenSession | null>;
  // Writes throw RefusedWriteError when storage refuses them for good.
  // Opens the day's session; the same `clientId` or an already open session returns that session.
  createSession(key: SessionKey & { userId: string; clientId: string }): Promise<OpenSession>;
  // The sets of a session.
  loggedSets(sessionId: string): Promise<LoggedSet[]>;
  // Her latest logged values per exercise (by `exercise_id`), leaving out one session.
  latestSetValues(exerciseIds: string[], excludeSessionId: string | null): Promise<Record<string, SetValues>>;
  // Her last 2 completed sessions per exercise (by `exercise_id`), most recent first, sets by `set_index`.
  // Open sessions are never included; exercises without history are left out of the record.
  recentSessions(exerciseIds: string[]): Promise<Record<string, ExerciseSession[]>>;
  // Fatigue (1-10) of her most recent weekly check-in in the enrollment; null when she has none.
  latestWeeklyFatigue(enrollmentId: string): Promise<number | null>;
  // Upsert on `clientId`: a retry updates the set it created.
  saveSet(set: { sessionId: string; dayExerciseId: string; setIndex: number; clientId: string; values: SetValues }): Promise<void>;
  // Marks the session finished (the day completed).
  completeSession(sessionId: string): Promise<void>;
  // The diary of the latest completed session of a day of her block week, in any version of the day
  // (by day index); null without one (odd/tasks/e14-wix-parity.md S1, S3).
  sessionDiary(key: { enrollmentId: string; blockPosition: number; week: number; dayIndex: number }): Promise<SessionDiaryRecord | null>;
  // Writes the diary of her session; RefusedWriteError when the session is not hers.
  saveDiary(sessionId: string, diary: SessionDiary): Promise<void>;
  // The blocks of the program her active enrollments bought (odd/tasks/e21-week-by-completion.md S4).
  purchasedBlocks(programId: string): Promise<number[]>;
  // Her "next week" button (S3-S5): moves her from `from` to the next week, recording the days she left
  // undone and her optional reason. `moved` is false when she was no longer on `from` (another tab
  // moved her) or when week 4 has no bought block after it; `position` is where she is afterwards.
  advanceWeek(request: { programId: string; from: Position; missingDays: number[]; reason: string | null }): Promise<{ position: Position; moved: boolean }>;
}
