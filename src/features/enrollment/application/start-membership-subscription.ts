import type { EnrollmentRepository, PaymentGateway } from "./ports";
import type { StartMembershipCheckoutResult } from "./start-membership-checkout";

type Deps = {
  repository: EnrollmentRepository;
  gateway: PaymentGateway;
  successUrl: string;
  cancelUrl: string;
};

// A signed-in student subscribes to one auto-renewing card price (odd/tasks/e18-membership.md S4).
// Title, period and amount come from the stored price, never from the caller; only the price id is
// taken from the request. Only an active auto-renewing card price of an active plan opens Stripe.
export async function startMembershipSubscription(deps: Deps, request: { userId: string | null; priceId: string }): Promise<StartMembershipCheckoutResult> {
  if (!request.userId) return { status: "unauthenticated" };

  try {
    const price = await deps.repository.getMembershipPrice(request.priceId);
    if (!price?.isActive || price.paymentType !== "card_recurring") return { status: "not_on_sale" };

    const session = await deps.gateway.createMembershipSubscriptionSession({
      userId: request.userId,
      price,
      successUrl: deps.successUrl,
      cancelUrl: deps.cancelUrl,
    });
    return { status: "redirect", url: session.url };
  } catch (error) {
    console.error("Could not start the membership subscription", error);
    return { status: "unavailable" };
  }
}
