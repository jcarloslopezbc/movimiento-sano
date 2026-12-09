"use server";

import { revalidatePath } from "next/cache";

import { createServerSupabase } from "@/shared/infrastructure/supabase/server";
import { createServiceSupabase } from "@/shared/infrastructure/supabase/service";

import type { UploadPermission } from "../application/ports";
import { prepareReviewUpload, submitReview } from "../application/upload-review";
import { createBunnyReviewLibrary, readBunnyReviewEnv } from "../infrastructure/bunny-review-library";
import { createReviewUploadRepository } from "../infrastructure/supabase-review-uploads";

const UNAVAILABLE = "No pudimos preparar el envío. Intenta de nuevo en un momento.";

async function deps() {
  const env = readBunnyReviewEnv();
  if (!env) {
    console.error("The review library is not configured: set BUNNY_REVIEW_LIBRARY_ID and BUNNY_REVIEW_API_KEY");
    return null;
  }
  const supabase = await createServerSupabase();
  const { data } = await supabase.auth.getUser();
  return {
    userId: data.user?.id ?? null,
    repository: createReviewUploadRepository(supabase, createServiceSupabase()),
    videos: createBunnyReviewLibrary(env),
  };
}

export type PrepareUploadState = { permission: UploadPermission } | { message: string };

// Step 1 (odd/tasks/e15-technique-review.md S4): a signed permission to upload her video to the
// private review library. Only the review id comes from the caller; she must own it.
export async function prepareReviewUploadAction(reviewId: string): Promise<PrepareUploadState> {
  const d = await deps();
  if (!d) return { message: UNAVAILABLE };
  const result = await prepareReviewUpload(d, { userId: d.userId, reviewId, now: new Date() });
  if (result.status === "ready") return { permission: result.permission };
  if (result.status === "already_submitted") return { message: "Esta revisión ya tiene su video." };
  if (result.status === "unauthenticated") return { message: "Tu sesión terminó. Entra de nuevo para enviar tu video." };
  return { message: UNAVAILABLE };
}

export type SubmitReviewState =
  | { status: "submitted" }
  | { status: "not_uploaded" }
  | { status: "error"; message: string; fieldErrors?: { exercise?: string; note?: string } };

// Step 2, after the browser finished the upload: sends the review to the coach (S4, S5).
export async function submitReviewAction(reviewId: string, exercise: string, note: string): Promise<SubmitReviewState> {
  const d = await deps();
  if (!d) return { status: "error", message: UNAVAILABLE };
  const result = await submitReview(d, { userId: d.userId, reviewId, exercise, note, now: new Date() });
  switch (result.status) {
    case "submitted":
      revalidatePath("/app/revisiones");
      return { status: "submitted" };
    case "not_uploaded":
      return { status: "not_uploaded" };
    case "invalid":
      return {
        status: "error",
        message: "Revisa los campos marcados.",
        fieldErrors: {
          ...(result.errors.exercise ? { exercise: "Escribe qué ejercicio es (hasta 200 caracteres)." } : {}),
          ...(result.errors.note ? { note: "La nota puede tener hasta 1000 caracteres." } : {}),
        },
      };
    case "upload_failed":
      return { status: "error", message: "Tu video no se pudo procesar. Intenta subirlo de nuevo con otro archivo." };
    case "already_submitted":
      return { status: "error", message: "Esta revisión ya fue enviada." };
    case "unauthenticated":
      return { status: "error", message: "Tu sesión terminó. Entra de nuevo para enviar tu video." };
    default:
      return { status: "error", message: "No pudimos enviar tu revisión. Intenta de nuevo en un momento." };
  }
}
