import type { ActiveEnrollment, Profile } from "@/features/workout-session/domain/workout";

import type { CompletedSession, RoutineDay } from "../domain/adherence";
import type { WeightedSet } from "../domain/records";

// The routine a block uses for her environment and level, with the days it prescribes.
export type BlockRoutine = { blockPosition: number; weekOffset: number; days: RoutineDay[] };

// What the progress screen needs from storage (Supabase student client in production: RLS returns only
// her own sessions and sets). Reads throw when storage fails.
export interface ProgressRepository {
  // Her active enrollment today (the latest started when several); null without one.
  activeEnrollment(userId: string, today: string): Promise<ActiveEnrollment | null>;
  // Her purchase that starts later, when she has no active one (odd/tasks/e27-strength-launch.md S4).
  upcomingEnrollment(userId: string, today: string): Promise<{ programTitle: string; startsOn: string } | null>;
  // Her onboarding environment and level; null before she answers.
  profile(userId: string): Promise<Profile | null>;
  // The blocks of the program she can read titles of.
  blocks(programId: string): Promise<{ position: number; title: string; purchased: boolean }[]>;
  // The routines of her level per block position, one per environment (video and machines,
  // odd/tasks/e14-wix-parity.md S1); blocks without one are left out.
  routines(programId: string, level: Profile["level"]): Promise<BlockRoutine[]>;
  // The weeks of the program that are not published (odd/tasks/e27-strength-launch.md S6): their days are
  // not prescribed to her yet, so adherence does not count them.
  unpublishedWeeks(programId: string): Promise<{ blockPosition: number; week: number }[]>;
  // Sessions of the enrollment with `completed_at` (may repeat a block, week and day).
  completedSessions(enrollmentId: string): Promise<CompletedSession[]>;
  // Every set with weight logged in the enrollment, open sessions included.
  weightedSets(enrollmentId: string): Promise<WeightedSet[]>;
}
