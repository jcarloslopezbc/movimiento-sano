import type { TransferRefusal } from "../domain/storefront";
import { type EnrollmentRepository, type TransferMailer, TransferRefusedError } from "./ports";

export type RequestTransferResult = { status: "requested"; reference: string } | { status: TransferRefusal } | { status: "unavailable" };

// A signed-in student asks to pay an offer by bank transfer (S4): a pending payment with a
// reference. It grants nothing until staff confirm it. The database re-checks everything. When a
// mailer is given she also gets the details by email; a failed email never fails the request (the
// page shows the same details).
export async function requestTransfer(
  deps: { repository: EnrollmentRepository; mailer?: TransferMailer },
  request: { userId: string | null; email?: string | null; offerId: string },
): Promise<RequestTransferResult> {
  if (!request.userId) return { status: "unauthenticated" };
  try {
    const transfer = await deps.repository.requestTransfer(request.offerId);
    if (deps.mailer && request.email) await emailInstructions(deps.repository, deps.mailer, request.email, transfer);
    return { status: "requested", reference: transfer.reference };
  } catch (error) {
    if (error instanceof TransferRefusedError) return { status: error.reason };
    console.error("Could not request the transfer", error);
    return { status: "unavailable" };
  }
}

export async function emailInstructions(
  repository: EnrollmentRepository,
  mailer: TransferMailer,
  to: string,
  transfer: { reference: string; amountMxn: number; startsOn?: string },
): Promise<void> {
  try {
    const account = await repository.getTransferAccount();
    if (!account) return;
    await mailer.sendTransferInstructions({ to, reference: transfer.reference, amountMxn: transfer.amountMxn, account, ...(transfer.startsOn ? { startsOn: transfer.startsOn } : {}) });
  } catch (error) {
    console.error(`Could not email the transfer details of ${transfer.reference}`, error);
  }
}
