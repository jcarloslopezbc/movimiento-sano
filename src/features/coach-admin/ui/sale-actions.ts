"use server";

import { revalidatePath } from "next/cache";

import { deleteOffer, saveOffer } from "@/features/program/application/edit-sale";

import { DELETE_MESSAGES, type FormState, toFormState } from "./form-state";
import { isUuid, PROGRAMS_PATH, staffContentRepository } from "./staff-content";

// Server Actions for a program's offers (odd/tasks/e2-sale-periods.md S2, S5). Same rules as
// program-actions: each one checks the staff role first and accepts only uuid ids.

const FIELDS = ["title", "periods", "priceMxn", "accessMonths", "isActive", "promoPriceMxn", "promoUntil"] as const;
const GONE: FormState = { status: "error", message: "Ya no existe: alguien más lo borró. Recarga la página." };

export async function saveOfferAction(programId: string, offerId: string | null, _previous: FormState, formData: FormData): Promise<FormState> {
  const repository = await staffContentRepository();
  if (!isUuid(programId) || (offerId !== null && !isUuid(offerId))) return GONE;
  const values: Record<string, string> = {};
  for (const field of FIELDS) {
    const value = formData.get(field);
    values[field] = typeof value === "string" ? value : "";
  }
  const result = await saveOffer(repository, programId, values, offerId ?? undefined);
  if (result.status === "saved") {
    revalidatePath(PROGRAMS_PATH, "layout");
    // A new offer leaves the form empty for the next one.
    if (offerId === null) return { status: "saved", message: "Oferta agregada." };
  }
  return toFormState(result, values, "offer");
}

export async function deleteOfferAction(programId: string, offerId: string): Promise<FormState> {
  const repository = await staffContentRepository();
  if (!isUuid(programId) || !isUuid(offerId)) return GONE;
  const result = await deleteOffer(repository, programId, offerId);
  if (result.status !== "deleted") return { status: "error", message: DELETE_MESSAGES[result.status] };
  revalidatePath(PROGRAMS_PATH, "layout");
  return { status: "saved", message: "Oferta borrada." };
}
