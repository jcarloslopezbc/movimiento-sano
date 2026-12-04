import type { EnrollmentRepository, PaymentGateway } from "./ports";

export type StartCardCheckoutResult =
  | { status: "redirect"; url: string }
  | { status: "unauthenticated" }
  | { status: "not_on_sale" }
  | { status: "nothing_to_buy" }
  | { status: "unavailable" };

type Deps = {
  repository: EnrollmentRepository;
  gateway: PaymentGateway;
  successUrl: string;
  cancelUrl: string;
};

// A signed-in student pays one offer by card (S1, S2). Price, title and access come from the
// stored offer, never from the caller; only the offer id is taken from the request.
export async function startCardCheckout(
  deps: Deps,
  request: { userId: string | null; offerId: string },
): Promise<StartCardCheckoutResult> {
  if (!request.userId) return { status: "unauthenticated" };

  try {
    const offer = await deps.repository.getOffer(request.offerId);
    if (!offer?.isActive) return { status: "not_on_sale" };

    if ((await deps.repository.nextPurchasableBlock(offer.programId)) === null) return { status: "nothing_to_buy" };

    const session = await deps.gateway.createCheckoutSession({
      userId: request.userId,
      offer,
      successUrl: deps.successUrl,
      cancelUrl: deps.cancelUrl,
    });
    return { status: "redirect", url: session.url };
  } catch (error) {
    console.error("Could not start the card checkout", error);
    return { status: "unavailable" };
  }
}
