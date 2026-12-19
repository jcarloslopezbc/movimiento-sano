import type { ActiveEnrollment, Video } from "@/features/workout-session/domain/workout";

import type { Equipment, EquipmentItem } from "../domain/welcome";

// `updatedAt`: last change to the text, video or equipment (odd/tasks/e23-welcome-unread.md S4).
export type ProgramWelcome = { welcomeMd: string | null; video: Video | null; equipment: EquipmentItem[]; updatedAt: string | null };

// Storage of a program's welcome (Supabase: students read it with an active enrollment; staff edit it).
export interface WelcomeRepository {
  // Her active enrollment today, as the Today screen reads it.
  activeEnrollment(userId: string, today: string): Promise<ActiveEnrollment | null>;
  // The welcome of a program, equipment in order; null when she cannot read the program.
  welcome(programId: string): Promise<ProgramWelcome | null>;
  // When she last opened the welcome of the program; null if never (odd/tasks/e23-welcome-unread.md S3).
  seenAt(userId: string, programId: string): Promise<string | null>;
  // Records that she opened it now (the server sets the time); throws when storage fails or refuses.
  markSeen(userId: string, programId: string): Promise<void>;
  // Staff writes; they throw when storage fails or refuses.
  setWelcomeText(programId: string, text: string | null): Promise<void>;
  // Adds the item after the last one of the program.
  addEquipment(programId: string, item: Equipment): Promise<void>;
  updateEquipment(id: string, item: Equipment): Promise<void>;
  deleteEquipment(id: string): Promise<void>;
}
