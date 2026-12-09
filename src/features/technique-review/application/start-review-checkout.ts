import type { ReviewCheckoutGateway, ReviewSettingsReader } from "./ports";

export type StartReviewCheckoutResult =
  | { status: "redirect"; url: string }
  | { status: "unauthenticated" }
  | { status: "not_on_sale" }
  | { status: "unavailable" };

type Deps = {
  settings: ReviewSettingsReader;
  gateway: ReviewCheckoutGateway;
  successUrl: string;
  cancelUrl: string;
};

// A signed-in student pays one technique review by card (odd/tasks/e15-technique-review.md S1-S3).
// The price comes from the stored settings, never from the caller.
export async function startReviewCheckout(deps: Deps, request: { userId: string | null }): Promise<StartReviewCheckoutResult> {
  if (!request.userId) return { status: "unauthenticated" };
  try {
    const settings = await deps.settings.read();
    if (!settings) return { status: "unavailable" };
    if (!settings.isActive) return { status: "not_on_sale" };
    const session = await deps.gateway.createReviewCheckoutSession({
      userId: request.userId,
      priceMxn: settings.priceMxn,
      successUrl: deps.successUrl,
      cancelUrl: deps.cancelUrl,
    });
    return { status: "redirect", url: session.url };
  } catch (error) {
    console.error("Could not start the review checkout", error);
    return { status: "unavailable" };
  }
}
