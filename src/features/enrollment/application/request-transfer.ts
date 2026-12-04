import type { TransferRefusal } from "../domain/storefront";
import { type EnrollmentRepository, TransferRefusedError } from "./ports";

export type RequestTransferResult = { status: "requested"; reference: string } | { status: TransferRefusal } | { status: "unavailable" };

// A signed-in student asks to pay an offer by bank transfer (S4): a pending payment with a
// reference. It grants nothing until staff confirm it. The database re-checks everything.
export async function requestTransfer(
  deps: { repository: EnrollmentRepository },
  request: { userId: string | null; offerId: string },
): Promise<RequestTransferResult> {
  if (!request.userId) return { status: "unauthenticated" };
  try {
    const transfer = await deps.repository.requestTransfer(request.offerId);
    return { status: "requested", reference: transfer.reference };
  } catch (error) {
    if (error instanceof TransferRefusedError) return { status: error.reason };
    console.error("Could not request the transfer", error);
    return { status: "unavailable" };
  }
}
