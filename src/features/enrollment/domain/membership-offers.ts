// What the storefront shows about membership plans (odd/tasks/e18-membership.md S8). Pure, no I/O.
// Labels and parsing of periods and payment types come from the shared membership module.

import {
  MEMBERSHIP_PERIODS,
  type MembershipPaymentType,
  type MembershipPeriod,
  paymentTypeLabel,
  periodLabel,
  renewalLabel,
} from "@/features/membership/domain/membership";

import { formatPrice } from "./storefront";

export type MembershipPriceOffer = { id: string; period: MembershipPeriod; paymentType: MembershipPaymentType; priceMxn: number };

// An active plan with its active prices, as the student client reads them.
export type MembershipPlanOffer = {
  id: string;
  title: string;
  description: string | null;
  // Only the programs she is allowed to read; the plan may include more.
  programTitles: string[];
  prices: MembershipPriceOffer[];
};

// A price she can pay now: `method` is the button it gets (a subscription says how often it renews).
export type MembershipMethod = "card" | "transfer" | "card_recurring";
export type MembershipOptionView = { priceId: string; method: MembershipMethod; label: string; price: string; renewal?: string };
export type MembershipPlanView = {
  id: string;
  title: string;
  description: string | null;
  programTitles: string[];
  periods: { period: MembershipPeriod; label: string; options: MembershipOptionView[] }[];
};

const METHODS: readonly MembershipMethod[] = ["card", "transfer", "card_recurring"];

// Prices grouped by period (monthly first): card, transfer, then the auto-renewing subscription.
// Transfer prices need transfers enabled. A plan with nothing payable is left out.
export function presentMembershipPlans(plans: MembershipPlanOffer[], { transfersEnabled }: { transfersEnabled: boolean }): MembershipPlanView[] {
  const views: MembershipPlanView[] = [];
  for (const plan of plans) {
    const periods = MEMBERSHIP_PERIODS.flatMap((period) => {
      const options = METHODS.flatMap((method) => {
        if (method === "transfer" && !transfersEnabled) return [];
        return plan.prices
          .filter((price) => price.period === period && price.paymentType === method)
          .map((price): MembershipOptionView => ({
            priceId: price.id,
            method,
            label: paymentTypeLabel(method),
            price: formatPrice(price.priceMxn),
            ...(method === "card_recurring" ? { renewal: renewalLabel(period) } : {}),
          }));
      });
      return options.length === 0 ? [] : [{ period, label: periodLabel(period), options }];
    });
    if (periods.length > 0) views.push({ id: plan.id, title: plan.title, description: plan.description, programTitles: plan.programTitles, periods });
  }
  return views;
}
