"use server";

import { revalidatePath } from "next/cache";

import type { FormState } from "@/features/coach-admin/ui/form-state";
import { requireStaff } from "@/features/profiles/ui/require-staff";
import { createServerSupabase } from "@/shared/infrastructure/supabase/server";

import { answerReview } from "../application/answer-review";
import { createResendReviewMailer, readReviewMailEnv } from "../infrastructure/resend-review-mailer";
import { createReviewAnswerRepository } from "../infrastructure/supabase-coach-reviews";

// Server Action of the inbox (odd/tasks/e15-technique-review.md S1, S8). Checks the staff role
// first; the database checks again.
export async function answerReviewAction(_previous: FormState, formData: FormData): Promise<FormState> {
  await requireStaff();
  const reviewId = String(formData.get("reviewId") ?? "");
  const answer = String(formData.get("answer") ?? "");
  const mailEnv = readReviewMailEnv();
  const result = await answerReview(
    { repository: createReviewAnswerRepository(await createServerSupabase()), mailer: mailEnv ? createResendReviewMailer(mailEnv) : null },
    { reviewId, answer },
  );
  if (result.status === "invalid") {
    return {
      status: "error",
      message: "Revisa los campos marcados.",
      fieldErrors: { answer: "Escribe la respuesta (hasta 4000 caracteres)." },
      values: { answer },
    };
  }
  if (result.status === "not_submitted") {
    return { status: "error", message: "Esta revisión ya fue respondida.", values: { answer } };
  }
  if (result.status === "unavailable") {
    return { status: "error", message: "No pudimos guardar la respuesta. Intenta de nuevo en un momento.", values: { answer } };
  }
  revalidatePath("/admin/revisiones");
  return {
    status: "saved",
    message: result.emailed ? "Respuesta enviada. Le avisamos por correo." : "Respuesta guardada. La alumna la verá en la app.",
  };
}
