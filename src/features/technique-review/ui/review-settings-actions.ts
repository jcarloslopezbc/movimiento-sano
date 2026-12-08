"use server";

import { revalidatePath } from "next/cache";

import type { FormState } from "@/features/coach-admin/ui/form-state";
import { requireStaff } from "@/features/profiles/ui/require-staff";
import { createServerSupabase } from "@/shared/infrastructure/supabase/server";

import { saveReviewSettings } from "../application/review-settings";
import { createReviewSettingsWriter } from "../infrastructure/supabase-review-settings";

const REVIEWS_PATH = "/admin/revisiones";

// Server Action of /admin/revisiones (odd/tasks/e15-technique-review.md S2). Checks the staff role
// first; RLS checks again.
export async function saveReviewSettingsAction(_previous: FormState, formData: FormData): Promise<FormState> {
  await requireStaff();
  const raw = formData.get("price");
  const price = typeof raw === "string" ? raw : "";
  const isActive = formData.get("isActive") === "on";
  const values = { price, isActive: isActive ? "on" : "" };
  const result = await saveReviewSettings(createReviewSettingsWriter(await createServerSupabase()), { price, isActive });
  if (result.status === "invalid") {
    return {
      status: "error",
      message: "Revisa los campos marcados.",
      fieldErrors: { price: "Escribe un precio entre $10 y $99,999.99, por ejemplo 350." },
      values,
    };
  }
  if (result.status === "unavailable") {
    return { status: "error", message: "No pudimos guardar. Intenta de nuevo en un momento.", values };
  }
  revalidatePath(REVIEWS_PATH);
  return { status: "saved", message: "Listo. Guardamos el precio de la revisión." };
}
