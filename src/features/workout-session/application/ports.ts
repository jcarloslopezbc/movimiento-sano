import type { ActiveEnrollment, DaySummary, LoggedSet, OpenSession, Profile, Routine, SetValues, TodayExercise } from "../domain/workout";

// Where a session lives: her enrollment, the routine day, and her block and week in the block.
export type SessionKey = { enrollmentId: string; dayId: string; blockPosition: number; week: number };

// What the Today screen and set logging need from storage (Supabase student client in production: RLS hides
// every block, routine, day and video she has not unlocked). Reads throw when storage fails.
export interface WorkoutRepository {
  // Her active enrollment today (the latest started when several); null without one.
  activeEnrollment(userId: string, today: string): Promise<ActiveEnrollment | null>;
  // Her onboarding environment and level; null before she answers.
  profile(userId: string): Promise<Profile | null>;
  // The block at a position of the program; null when she cannot read it.
  block(programId: string, position: number): Promise<{ id: string; title: string } | null>;
  // The routine of her environment and level that the block uses; null when there is none.
  routineForBlock(blockId: string, profile: Profile): Promise<Routine | null>;
  // The days of a routine week, by day index.
  days(templateId: string, week: number): Promise<DaySummary[]>;
  // The exercises of a day in order, with their demo videos.
  exercises(dayId: string): Promise<TodayExercise[]>;
  // Day indexes she completed in a block week (sessions with `completed_at`).
  completedDays(enrollmentId: string, blockPosition: number, week: number): Promise<number[]>;
  // The day's open session (not finished); null when she has not started it.
  openSession(key: SessionKey): Promise<OpenSession | null>;
  // Opens the day's session; the same `clientId` or an already open session returns that session.
  createSession(key: SessionKey & { userId: string; clientId: string }): Promise<OpenSession>;
  // The sets of a session.
  loggedSets(sessionId: string): Promise<LoggedSet[]>;
  // Her latest logged values per exercise (by `exercise_id`), leaving out one session.
  latestSetValues(exerciseIds: string[], excludeSessionId: string | null): Promise<Record<string, SetValues>>;
  // Upsert on `clientId`: a retry updates the set it created.
  saveSet(set: { sessionId: string; dayExerciseId: string; setIndex: number; clientId: string; values: SetValues }): Promise<void>;
  // Marks the session finished (the day completed).
  completeSession(sessionId: string): Promise<void>;
}
