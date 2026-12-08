import type { WorkoutRepository } from "@/features/workout-session/application/ports";
import type { Video } from "@/features/workout-session/domain/workout";

import type { CheckInInput, CheckInScope } from "../domain/check-in";

export type CheckInKey = { enrollmentId: string; blockPosition: number; week: number };
export type LibraryVideoItem = { bodyZones: string[]; video: Video };

// What the check-in needs from storage (Supabase student client: RLS lets her read and write only
// her own check-ins, and only for the week she is in). The enrollment, routine and sessions come from
// the Today screen's repository, so both agree on her block and week.
export interface CheckInRepository
  extends Pick<WorkoutRepository, "activeEnrollment" | "profile" | "block" | "routinesForBlock" | "days" | "completedDays"> {
  // Her weekly check-in of a block week; null when she has not answered.
  existing(key: CheckInKey): Promise<CheckInInput | null>;
  // Creates or replaces (one per enrollment, scope, block and week). Throws when storage refuses.
  save(key: CheckInKey & { userId: string; scope: CheckInScope }, input: CheckInInput): Promise<void>;
  // The library in order (category, then position) with the video of each item.
  libraryItems(): Promise<LibraryVideoItem[]>;
}
