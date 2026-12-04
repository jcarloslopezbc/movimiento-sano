"use server";

import { revalidatePath } from "next/cache";

import { requireStaff } from "@/features/profiles/ui/require-staff";
import { createServerSupabase } from "@/shared/infrastructure/supabase/server";

import type { FormState } from "./form-state";
import { parseTransferSettings, transferResultMessage } from "./payment-validation";
import { isUuid } from "./staff-content";

// Server Actions of /admin/pagos (odd/tasks/e3-payments.md S4, S8). Each one checks the staff role
// first; RLS and the staff-only functions check again.

const PAYMENTS_PATH = "/admin/pagos";

function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

export async function saveTransferSettingsAction(_previous: FormState, formData: FormData): Promise<FormState> {
  await requireStaff();
  const values = {
    transferEnabled: text(formData, "transferEnabled"),
    clabe: text(formData, "clabe"),
    bank: text(formData, "bank"),
    recipient: text(formData, "recipient"),
  };
  const parsed = parseTransferSettings(values);
  if (!parsed.ok) return { status: "error", message: "Revisa los campos marcados.", fieldErrors: parsed.errors, values };

  const supabase = await createServerSupabase();
  const { error } = await supabase
    .from("payment_settings")
    .update({
      transfer_enabled: parsed.value.transferEnabled,
      clabe: parsed.value.clabe,
      bank: parsed.value.bank,
      recipient: parsed.value.recipient,
    })
    .eq("id", true);
  if (error) return { status: "error", message: "No pudimos guardar. Intenta de nuevo en un momento.", values };
  revalidatePath(PAYMENTS_PATH);
  return { status: "saved", message: "Datos de transferencia guardados." };
}

async function reviewTransfer(action: "confirm" | "reject", paymentId: string): Promise<FormState> {
  await requireStaff();
  if (!isUuid(paymentId)) return transferResultMessage(action, null, "P0002");
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc(action === "confirm" ? "confirm_transfer" : "reject_transfer", { payment: paymentId });
  revalidatePath(PAYMENTS_PATH);
  if (error) return transferResultMessage(action, null, error.code);
  const status = (data as { status?: unknown } | null)?.status;
  return transferResultMessage(action, typeof status === "string" ? { status } : null);
}

export async function confirmTransferAction(paymentId: string): Promise<FormState> {
  return reviewTransfer("confirm", paymentId);
}

export async function rejectTransferAction(paymentId: string): Promise<FormState> {
  return reviewTransfer("reject", paymentId);
}
