import { formatPrice } from "../domain/storefront";
import type { TransferRefusal } from "../domain/storefront";
import { createServerSupabase } from "@/shared/infrastructure/supabase/server";
import { sendStaffNotification } from "@/features/notifications/infrastructure/server-notifications";
import { type EnrollmentRepository, type TransferMailer, TransferRefusedError } from "./ports";
import { emailInstructions } from "./request-transfer";

export type RequestMembershipTransferResult = { status: "requested"; reference: string } | { status: TransferRefusal } | { status: "unavailable" };

// A signed-in student asks to pay a membership price by bank transfer (odd/tasks/e18-membership.md
// S3): a pending membership payment with a reference. It grants nothing until staff confirm it. The
// database re-checks everything. With a mailer she also gets the details by email; a failed email
// never fails the request (the page shows the same details).
export async function requestMembershipTransfer(
  deps: { repository: EnrollmentRepository; mailer?: TransferMailer },
  request: { userId: string | null; email?: string | null; priceId: string },
): Promise<RequestMembershipTransferResult> {
  if (!request.userId) return { status: "unauthenticated" };
  try {
    const transfer = await deps.repository.requestMembershipTransfer(request.priceId);
    await noticePendingTransfer(request.userId, request.email, transfer);
    if (deps.mailer && request.email) await emailInstructions(deps.repository, deps.mailer, request.email, transfer);
    return { status: "requested", reference: transfer.reference };
  } catch (error) {
    if (error instanceof TransferRefusedError) return { status: error.reason };
    console.error("Could not request the membership transfer", error);
    return { status: "unavailable" };
  }
}

// The staff notice of the pending membership transfer (push-notifications S2), sent only after the
// pending payment is recorded, and never able to fail the request itself. The dedup key is the
// payment row's id, so a repeated request for the same pending payment dedupes instead of a
// second notice. Her email is the label /admin/pagos shows for her row.
async function noticePendingTransfer(
  userId: string,
  email: string | null | undefined,
  transfer: { reference: string; amountMxn: number },
): Promise<void> {
  try {
    const supabase = await createServerSupabase();
    const { data, error } = await supabase
      .from("membership_payments")
      .select("id")
      .eq("provider_ref", transfer.reference)
      .eq("user_id", userId)
      .maybeSingle();
    if (error) throw new Error(`Could not read back the pending membership transfer: ${error.message}`, { cause: error });
    const paymentId = (data as { id: string } | null)?.id;
    if (!paymentId) return;
    await sendStaffNotification({
      kind: "staff.transfer_pending",
      data: { reference: transfer.reference, amount: formatPrice(transfer.amountMxn), email: email ?? "" },
      dedupKey: `transfer-pending:${paymentId}`,
    });
  } catch (error) {
    console.error("Could not record the pending membership-transfer notice", error);
  }
}
