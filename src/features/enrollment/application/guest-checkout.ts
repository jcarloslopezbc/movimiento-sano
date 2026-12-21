import { parseEmail } from "@/features/auth/domain/credentials";

import type { CheckoutOffer } from "../domain/checkout";
import type { PaymentGateway } from "./ports";

// Guest checkout on the launch landing (odd/tasks/app-launch-sale.md T2, S2): she pays before any
// account exists, with her email as the identity. The offer and the price come only from the
// database; the request carries just the email and the plan.

// The plan of the launch: one block, or the whole annual program.
export type GuestPlan = "block" | "full";

// The offers of the launch program, read with the service role (the guest has no session).
export interface GuestOfferCatalog {
  // The active offer of the launch program for the plan; null when it is not on sale.
  findLaunchOffer(plan: GuestPlan): Promise<CheckoutOffer | null>;
}

export type GuestCheckoutResult =
  | { status: "redirect"; url: string }
  | { status: "invalid_email" }
  | { status: "invalid_plan" }
  | { status: "not_on_sale" }
  | { status: "unavailable" };

export function parseGuestPlan(raw: unknown): GuestPlan | null {
  return raw === "block" || raw === "full" ? raw : null;
}

export async function startGuestCheckout(
  deps: { catalog: GuestOfferCatalog; gateway: PaymentGateway; successUrl: string; cancelUrl: string },
  request: { email: string; plan: string },
): Promise<GuestCheckoutResult> {
  const email = parseEmail(request.email);
  if (!email.ok) return { status: "invalid_email" };
  const plan = parseGuestPlan(request.plan);
  if (!plan) return { status: "invalid_plan" };

  try {
    const offer = await deps.catalog.findLaunchOffer(plan);
    if (!offer) return { status: "not_on_sale" };
    const session = await deps.gateway.createGuestCheckoutSession({
      email: email.value,
      offer,
      successUrl: deps.successUrl,
      cancelUrl: deps.cancelUrl,
    });
    return { status: "redirect", url: session.url };
  } catch (error) {
    console.error("Could not start the guest checkout", error);
    return { status: "unavailable" };
  }
}
