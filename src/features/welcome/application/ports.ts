import type { ActiveEnrollment, Video } from "@/features/workout-session/domain/workout";

import type { Equipment, EquipmentItem } from "../domain/welcome";

export type ProgramWelcome = { welcomeMd: string | null; video: Video | null; equipment: EquipmentItem[] };

// Storage of a program's welcome (Supabase: students read it with an active enrollment; staff edit it).
export interface WelcomeRepository {
  // Her active enrollment today, as the Today screen reads it.
  activeEnrollment(userId: string, today: string): Promise<ActiveEnrollment | null>;
  // The welcome of a program, equipment in order; null when she cannot read the program.
  welcome(programId: string): Promise<ProgramWelcome | null>;
  // Staff writes; they throw when storage fails or refuses.
  setWelcomeText(programId: string, text: string | null): Promise<void>;
  // Adds the item after the last one of the program.
  addEquipment(programId: string, item: Equipment): Promise<void>;
  updateEquipment(id: string, item: Equipment): Promise<void>;
  deleteEquipment(id: string): Promise<void>;
}
