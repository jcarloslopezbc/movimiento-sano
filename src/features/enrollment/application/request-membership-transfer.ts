import type { TransferRefusal } from "../domain/storefront";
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
    if (deps.mailer && request.email) await emailInstructions(deps.repository, deps.mailer, request.email, transfer);
    return { status: "requested", reference: transfer.reference };
  } catch (error) {
    if (error instanceof TransferRefusedError) return { status: error.reason };
    console.error("Could not request the membership transfer", error);
    return { status: "unavailable" };
  }
}
