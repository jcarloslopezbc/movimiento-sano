import type { PaymentStatus, TransferAccount, TransferPayment } from "../domain/storefront";
import type { EnrollmentRepository } from "./ports";

export type TransferInstructions = { status: "not_found" } | { status: "found"; transfer: TransferPayment; account: TransferAccount | null };

// Her own transfer plus the bank details to pay it. Details show only while the transfer is
// pending and the administrator keeps transfers enabled.
export async function readTransferInstructions(
  deps: { repository: EnrollmentRepository },
  request: { userId: string | null; reference: string },
): Promise<TransferInstructions> {
  if (!request.userId) return { status: "not_found" };
  const transfer = await deps.repository.getTransfer(request.userId, request.reference);
  if (!transfer) return { status: "not_found" };
  const account = transfer.status === "pending" ? await deps.repository.getTransferAccount() : null;
  return { status: "found", transfer, account };
}

export type CardPaymentReading = { status: "recorded"; payment: PaymentStatus; kind: "program" | "membership"; startsOn?: string } | { status: "not_yet" };

// Whether the webhook has recorded her card payment of this Checkout session yet.
export async function readCardPayment(
  deps: { repository: EnrollmentRepository },
  request: { userId: string; sessionId: string | undefined },
): Promise<CardPaymentReading> {
  if (!request.sessionId) return { status: "not_yet" };
  const payment = await deps.repository.getCardPayment(request.userId, request.sessionId);
  return payment
    ? { status: "recorded", payment: payment.status, kind: payment.kind, ...(payment.startsOn ? { startsOn: payment.startsOn } : {}) }
    : { status: "not_yet" };
}
