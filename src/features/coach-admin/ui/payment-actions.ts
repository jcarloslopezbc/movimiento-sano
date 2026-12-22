"use server";

import { revalidatePath } from "next/cache";

import { requireStaff } from "@/features/profiles/ui/require-staff";
import { formatPrice } from "@/features/enrollment/domain/storefront";
import { sendNotification, sendStaffNotification } from "@/features/notifications/infrastructure/server-notifications";
import { readEmails } from "./payment-data";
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
  const row = data as { id: string; status: string; user_id: string | null; email: string | null; program_id: string; provider_session_id: string; amount_mxn: number | string } | null;
  if (row) {
    if (action === "confirm") await noticeConfirmedTransfer(supabase, row);
    else await noticeRejectedTransfer(supabase, row);
  }
  const status = (row as { status?: unknown } | null)?.status;
  return transferResultMessage(action, typeof status === "string" ? { status } : null);
}

// The buyer label exactly as /admin/pagos shows it (payment-data.ts): her account email, else the
// guest email she paid with, else "account deleted".
function buyerLabel(row: { user_id: string | null; email: string | null }, emails: Map<string, string>): string {
  return row.user_id ? (emails.get(row.user_id) ?? row.user_id) : row.email ? `${row.email} (Invitada sin cuenta)` : "Cuenta borrada";
}

// The notices of a confirmed transfer (push-notifications S2), sent after the RPC already granted
// it, and never able to fail the action: every failure here is logged and swallowed.
async function noticeConfirmedTransfer(
  supabase: Awaited<ReturnType<typeof createServerSupabase>>,
  row: { id: string; status: string; user_id: string | null; email: string | null; program_id: string; amount_mxn: number | string },
): Promise<void> {
  if (row.status !== "paid") return;
  try {
    const { data: program, error } = await supabase.from("programs").select("title").eq("id", row.program_id).maybeSingle();
    if (error) throw new Error(`Could not read the program of the confirmed transfer: ${error.message}`, { cause: error });
    const title = (program as { title: string } | null)?.title ?? "Programa";
    const emails = await readEmails(row.user_id ? [row.user_id] : []);
    const buyer = buyerLabel(row, emails);
    const data = { program: title, amount: formatPrice(Number(row.amount_mxn)), email: buyer };
    await sendStaffNotification({ kind: "staff.sale", data, dedupKey: `sale:${row.id}` });
    if (row.user_id) {
      await sendNotification({ kind: "student.payment_confirmed", data: { program: title }, recipients: [row.user_id], dedupKey: `payment-confirmed:${row.id}` });
    }
  } catch (error) {
    console.error("Could not record the confirmed-transfer notice", error);
  }
}

// Her notice that the transfer did not pass validation (push-notifications S1): only when the
// payment belongs to an account (a guest has nowhere to receive it).
async function noticeRejectedTransfer(
  supabase: Awaited<ReturnType<typeof createServerSupabase>>,
  row: { id: string; status: string; user_id: string | null; provider_session_id: string },
): Promise<void> {
  if (row.status !== "failed" || !row.user_id) return;
  try {
    await sendNotification({
      kind: "student.payment_rejected",
      data: { reference: row.provider_session_id },
      recipients: [row.user_id],
      dedupKey: `payment-rejected:${row.id}`,
    });
  } catch (error) {
    console.error("Could not record the rejected-transfer notice", error);
  }
}

export async function confirmTransferAction(paymentId: string): Promise<FormState> {
  return reviewTransfer("confirm", paymentId);
}

export async function rejectTransferAction(paymentId: string): Promise<FormState> {
  return reviewTransfer("reject", paymentId);
}
