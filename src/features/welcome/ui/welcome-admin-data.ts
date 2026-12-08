import "server-only";

import type { LinkedVideo } from "@/features/program/domain/video";
import { requireStaff } from "@/features/profiles/ui/require-staff";
import { createServerSupabase } from "@/shared/infrastructure/supabase/server";

import type { EquipmentItem } from "../domain/welcome";

export type AdminWelcome = { welcomeMd: string | null; video: LinkedVideo | null; equipment: EquipmentItem[] };

// The welcome section of a program in the CMS (odd/tasks/e14-wix-parity.md S2), after the staff check.
export async function loadProgramWelcome(programId: string): Promise<AdminWelcome> {
  await requireStaff();
  const supabase = await createServerSupabase();
  const [program, equipment] = await Promise.all([
    supabase.from("programs").select("welcome_md, video:videos!programs_welcome_video_id_fkey(id, title, duration_seconds)").eq("id", programId).single(),
    supabase.from("program_equipment").select("id, name, url").eq("program_id", programId).order("position").order("created_at"),
  ]);
  if (program.error) throw new Error(`Could not read the program welcome: ${program.error.message}`, { cause: program.error });
  if (equipment.error) throw new Error(`Could not read the program equipment: ${equipment.error.message}`, { cause: equipment.error });
  const video = program.data.video as unknown as { id: string; title: string; duration_seconds: number | null } | null;
  return {
    welcomeMd: program.data.welcome_md,
    video: video ? { id: video.id, title: video.title, durationSeconds: video.duration_seconds } : null,
    equipment: equipment.data ?? [],
  };
}
