import type { MembershipPaymentType } from "@/features/membership/domain/membership";

// Her subscription as the switch needs it: only the owner can read it (RLS).
export type OwnSubscription = {
  subscriptionId: string | null;
  paymentType: MembershipPaymentType;
  status: string;
  startsOn: string;
  endsOn: string;
};

export interface SubscriptionStore {
  // Her own membership by id; null when it does not exist or is not hers.
  findOwnSubscription(userId: string, membershipId: string): Promise<OwnSubscription | null>;
  // Records the flag so her account shows it at once (the Stripe webhook records the same later).
  saveAutoRenew(subscriptionId: string, autoRenew: boolean): Promise<void>;
}

// The payment provider's side of the switch (the Stripe gateway implements it).
export interface SubscriptionBilling {
  setSubscriptionAutoRenew(subscriptionId: string, autoRenew: boolean): Promise<void>;
}

export type SetAutoRenewResult = "updated" | "unauthenticated" | "not_found" | "not_active" | "unavailable";

// She turns the renewal of her active subscription off or on (odd/tasks/e18-membership.md S4, S8):
// Stripe is asked first, so the page never shows a change Stripe did not make. Her access is never
// touched: it lasts until the end date either way.
export async function setAutoRenew(
  deps: { store: SubscriptionStore; billing: SubscriptionBilling; today: string },
  request: { userId: string | null; membershipId: string; autoRenew: boolean },
): Promise<SetAutoRenewResult> {
  if (!request.userId) return "unauthenticated";
  try {
    const membership = await deps.store.findOwnSubscription(request.userId, request.membershipId);
    if (!membership) return "not_found";
    const active = membership.paymentType === "card_recurring" && membership.status === "active" && membership.endsOn >= deps.today;
    if (!active || !membership.subscriptionId) return "not_active";

    await deps.billing.setSubscriptionAutoRenew(membership.subscriptionId, request.autoRenew);
    await deps.store.saveAutoRenew(membership.subscriptionId, request.autoRenew);
    return "updated";
  } catch (error) {
    console.error("Could not change the auto-renew of a subscription", error);
    return "unavailable";
  }
}
