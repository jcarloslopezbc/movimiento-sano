"use server";

import { redirect } from "next/navigation";

import { membershipsEnabled } from "@/shared/infrastructure/memberships-enabled";
import { createServerSupabase } from "@/shared/infrastructure/supabase/server";

import { chooseProgram } from "../application/choose-program";
import { createSupabaseMyProgramsRepository } from "../infrastructure/supabase-my-programs-repository";

// "Empezar" / "Continuar": makes the program the one Today shows, then goes there. When her membership no
// longer includes it, she stays on "Mis programas" (which then lists what she still has).
export async function chooseProgramAction(formData: FormData): Promise<void> {
  if (!membershipsEnabled()) redirect("/app");
  const programId = formData.get("programId");
  const enrollmentId = formData.get("enrollmentId");
  const supabase = await createServerSupabase();
  const { data } = await supabase.auth.getUser();
  if (!data.user || typeof programId !== "string") redirect("/app/programas");
  const result = await chooseProgram(createSupabaseMyProgramsRepository(supabase), {
    programId,
    enrollmentId: typeof enrollmentId === "string" && enrollmentId ? enrollmentId : null,
  });
  redirect(result === "chosen" ? "/app" : "/app/programas");
}
