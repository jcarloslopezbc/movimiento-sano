import type { EnrollmentRepository, PaymentGateway } from "./ports";

export type StartMembershipCheckoutResult =
  | { status: "redirect"; url: string }
  | { status: "unauthenticated" }
  | { status: "not_on_sale" }
  | { status: "unavailable" };

type Deps = {
  repository: EnrollmentRepository;
  gateway: PaymentGateway;
  successUrl: string;
  cancelUrl: string;
};

// A signed-in student pays one prepaid membership price by card (odd/tasks/e18-membership.md S3).
// Title, period and amount come from the stored price, never from the caller; only the price id is
// taken from the request. Only a prepaid card price opens Stripe: transfers have their own flow and
// subscriptions are sold elsewhere.
export async function startMembershipCheckout(deps: Deps, request: { userId: string | null; priceId: string }): Promise<StartMembershipCheckoutResult> {
  if (!request.userId) return { status: "unauthenticated" };

  try {
    const price = await deps.repository.getMembershipPrice(request.priceId);
    if (!price?.isActive || price.paymentType !== "card") return { status: "not_on_sale" };

    const session = await deps.gateway.createMembershipCheckoutSession({
      userId: request.userId,
      price,
      successUrl: deps.successUrl,
      cancelUrl: deps.cancelUrl,
    });
    return { status: "redirect", url: session.url };
  } catch (error) {
    console.error("Could not start the membership checkout", error);
    return { status: "unavailable" };
  }
}
