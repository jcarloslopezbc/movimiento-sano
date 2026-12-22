"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { MEMBERSHIP_PAYMENT_TYPES, MEMBERSHIP_PERIODS } from "@/features/membership/domain/membership";
import { formatPrice } from "@/features/enrollment/domain/storefront";
import { sendNotification, sendStaffNotification } from "@/features/notifications/infrastructure/server-notifications";
import { requireStaff } from "@/features/profiles/ui/require-staff";
import { createServerSupabase } from "@/shared/infrastructure/supabase/server";

import type { FormState } from "./form-state";
import { activeFieldName, deletePlanMessage, membershipTransferResultMessage, parsePlanInput, parsePriceGrid, parseProgramSelection, priceFieldName } from "./membership-validation";
import { isUuid } from "./staff-content";
import { readEmails } from "./payment-data";

// Server Actions of /admin/membresias and the membership transfers of /admin/pagos
// (odd/tasks/e18-membership.md S1, S2, S9). Each one checks the staff role first; RLS checks again.

const PLANS_PATH = "/admin/membresias";
const PAYMENTS_PATH = "/admin/pagos";
const GONE: FormState = { status: "error", message: "Ya no existe ese plan. Recarga la página." };
const UNAVAILABLE: FormState = { status: "error", message: "No pudimos guardar. Intenta de nuevo en un momento." };

function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

function planValues(formData: FormData) {
  return { title: text(formData, "title"), description: text(formData, "description"), isActive: text(formData, "isActive") };
}

// planId null creates the plan and opens its page (programs and prices come next).
export async function savePlanAction(planId: string | null, _previous: FormState, formData: FormData): Promise<FormState> {
  await requireStaff();
  if (planId !== null && !isUuid(planId)) return GONE;
  const values = planValues(formData);
  const parsed = parsePlanInput(values);
  if (!parsed.ok) return { status: "error", message: "Revisa los campos marcados.", fieldErrors: parsed.errors, values };
  const row = { title: parsed.value.title, description: parsed.value.description, is_active: parsed.value.isActive };
  const supabase = await createServerSupabase();
  if (planId === null) {
    const { data, error } = await supabase.from("membership_plans").insert(row).select("id").single();
    if (error) return { ...UNAVAILABLE, values };
    revalidatePath(PLANS_PATH, "layout");
    redirect(`${PLANS_PATH}/${(data as { id: string }).id}`);
  }
  const { data, error } = await supabase.from("membership_plans").update(row).eq("id", planId).select("id");
  if (error) return { ...UNAVAILABLE, values };
  if (data.length === 0) return GONE;
  revalidatePath(PLANS_PATH, "layout");
  return { status: "saved", message: "Plan guardado." };
}

// Replaces the plan's programs with the ticked ones: removes the unticked, adds the new.
export async function savePlanProgramsAction(planId: string, _previous: FormState, formData: FormData): Promise<FormState> {
  await requireStaff();
  if (!isUuid(planId)) return GONE;
  const selected = parseProgramSelection(formData.getAll("programIds").filter((value): value is string => typeof value === "string"));
  const supabase = await createServerSupabase();
  const current = await supabase.from("membership_plan_programs").select("program_id").eq("plan_id", planId);
  if (current.error) return UNAVAILABLE;
  const existing = new Set((current.data as { program_id: string }[]).map((row) => row.program_id));
  const toAdd = selected.filter((id) => !existing.has(id));
  const toRemove = [...existing].filter((id) => !selected.includes(id));
  if (toAdd.length > 0) {
    const { error } = await supabase.from("membership_plan_programs").insert(toAdd.map((program_id) => ({ plan_id: planId, program_id })));
    if (error) return error.code === "23503" ? { status: "error", message: "Alguno de los programas ya no existe. Recarga la página." } : UNAVAILABLE;
  }
  if (toRemove.length > 0) {
    const { error } = await supabase.from("membership_plan_programs").delete().eq("plan_id", planId).in("program_id", toRemove);
    if (error) return UNAVAILABLE;
  }
  revalidatePath(PLANS_PATH, "layout");
  return { status: "saved", message: "Programas del plan guardados." };
}

// One row per plan, period and payment type: ticked prices are upserted, empty cells are removed.
export async function savePlanPricesAction(planId: string, _previous: FormState, formData: FormData): Promise<FormState> {
  await requireStaff();
  if (!isUuid(planId)) return GONE;
  const values: Record<string, string> = {};
  for (const period of MEMBERSHIP_PERIODS) {
    for (const type of MEMBERSHIP_PAYMENT_TYPES) {
      for (const name of [priceFieldName(period, type), activeFieldName(period, type)]) values[name] = text(formData, name);
    }
  }
  const parsed = parsePriceGrid(values);
  if (!parsed.ok) return { status: "error", message: "Revisa los precios marcados.", fieldErrors: parsed.errors, values };
  const supabase = await createServerSupabase();
  if (parsed.value.prices.length > 0) {
    const { error } = await supabase.from("membership_prices").upsert(
      parsed.value.prices.map((price) => ({ plan_id: planId, period: price.period, payment_type: price.paymentType, price_mxn: price.priceMxn, is_active: price.isActive })),
      { onConflict: "plan_id,period,payment_type" },
    );
    if (error) return { ...(error.code === "23503" ? GONE : UNAVAILABLE), values };
  }
  for (const cell of parsed.value.cleared) {
    const { error } = await supabase.from("membership_prices").delete().eq("plan_id", planId).eq("period", cell.period).eq("payment_type", cell.paymentType);
    if (error) return { ...UNAVAILABLE, values };
  }
  revalidatePath(PLANS_PATH, "layout");
  return { status: "saved", message: "Precios guardados." };
}

export async function deletePlanAction(planId: string): Promise<FormState> {
  await requireStaff();
  if (!isUuid(planId)) return GONE;
  const supabase = await createServerSupabase();
  const { error } = await supabase.from("membership_plans").delete().eq("id", planId);
  if (error) return { status: "error", message: deletePlanMessage(error.code) };
  revalidatePath(PLANS_PATH, "layout");
  redirect(PLANS_PATH);
}

async function reviewTransfer(action: "confirm" | "reject", paymentId: string): Promise<FormState> {
  await requireStaff();
  if (!isUuid(paymentId)) return membershipTransferResultMessage(action, null, "P0002");
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc(action === "confirm" ? "confirm_membership_transfer" : "reject_membership_transfer", { payment: paymentId });
  revalidatePath(PAYMENTS_PATH);
  // `strict` selects raise no_data_found (P0002) for a payment that is not a transfer.
  if (error) return membershipTransferResultMessage(action, null, error.code === "P0002" || error.code === "02000" ? "P0002" : error.code);
  const row = data as { id: string; status: string; user_id: string | null; plan_id: string; provider_ref: string; amount_mxn: number | string } | null;
  if (row) {
    if (action === "confirm") await noticeConfirmedTransfer(supabase, row);
    else await noticeRejectedTransfer(row);
  }
  const status = (row as { status?: unknown } | null)?.status;
  return membershipTransferResultMessage(action, typeof status === "string" ? { status } : null);
}

// The notices of a confirmed membership transfer (push-notifications S2), sent after the RPC
// already granted it, and never able to fail the action: every failure here is logged and swallowed.
async function noticeConfirmedTransfer(
  supabase: Awaited<ReturnType<typeof createServerSupabase>>,
  row: { id: string; status: string; user_id: string | null; plan_id: string; amount_mxn: number | string },
): Promise<void> {
  if (row.status !== "paid") return;
  try {
    const { data: plan, error } = await supabase.from("membership_plans").select("title").eq("id", row.plan_id).maybeSingle();
    if (error) throw new Error(`Could not read the plan of the confirmed membership transfer: ${error.message}`, { cause: error });
    const title = (plan as { title: string } | null)?.title ?? "Programa";
    const emails = await readEmails(row.user_id ? [row.user_id] : []);
    const data = { program: title, amount: formatPrice(Number(row.amount_mxn)), email: row.user_id ? (emails.get(row.user_id) ?? row.user_id) : "Cuenta borrada" };
    await sendStaffNotification({ kind: "staff.sale", data, dedupKey: `sale:${row.id}` });
    if (row.user_id) {
      await sendNotification({ kind: "student.payment_confirmed", data: { program: title }, recipients: [row.user_id], dedupKey: `payment-confirmed:${row.id}` });
    }
  } catch (error) {
    console.error("Could not record the confirmed membership-transfer notice", error);
  }
}

// Her notice that the transfer did not pass validation (push-notifications S1).
async function noticeRejectedTransfer(row: { id: string; status: string; user_id: string | null; provider_ref: string }): Promise<void> {
  if (row.status !== "failed" || !row.user_id) return;
  try {
    await sendNotification({
      kind: "student.payment_rejected",
      data: { reference: row.provider_ref },
      recipients: [row.user_id],
      dedupKey: `payment-rejected:${row.id}`,
    });
  } catch (error) {
    console.error("Could not record the rejected membership-transfer notice", error);
  }
}

export async function confirmMembershipTransferAction(paymentId: string): Promise<FormState> {
  return reviewTransfer("confirm", paymentId);
}

export async function rejectMembershipTransferAction(paymentId: string): Promise<FormState> {
  return reviewTransfer("reject", paymentId);
}
