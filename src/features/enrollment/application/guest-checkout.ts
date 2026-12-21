import { parseEmail } from "@/features/auth/domain/credentials";

import type { CheckoutOffer } from "../domain/checkout";
import type { PaymentGateway } from "./ports";

// Guest checkout on the launch landing (odd/tasks/app-launch-sale.md T2, T6, S2, S6): she pays
// before any account exists. The offer and the price come only from the database; the request
// carries just the plan and, since T6 (the card form no longer asks for it, Stripe Checkout
// collects it), an optional email.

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
  request: { email?: string | null; plan: string },
): Promise<GuestCheckoutResult> {
  // The email is optional now (T6, S6): when the form sends none, Stripe Checkout collects it on
  // the payment page. A sent one must still be usable.
  let email: string | null = null;
  if (request.email) {
    const parsed = parseEmail(request.email);
    if (!parsed.ok) return { status: "invalid_email" };
    email = parsed.value;
  }
  const plan = parseGuestPlan(request.plan);
  if (!plan) return { status: "invalid_plan" };

  try {
    const offer = await deps.catalog.findLaunchOffer(plan);
    if (!offer) return { status: "not_on_sale" };
    const session = await deps.gateway.createGuestCheckoutSession({
      email,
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
