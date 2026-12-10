import { describe, expect, it, vi } from "vitest";

import { type OwnSubscription, setAutoRenew, type SubscriptionBilling, type SubscriptionStore } from "./set-auto-renew";

const TODAY = "2026-12-10";
const SUBSCRIPTION: OwnSubscription = { subscriptionId: "sub_1", paymentType: "card_recurring", status: "active", startsOn: "2026-12-01", endsOn: "2026-12-31" };

function fakeStore(found: OwnSubscription | null = SUBSCRIPTION): SubscriptionStore {
  return { findOwnSubscription: vi.fn(async () => found), saveAutoRenew: vi.fn(async () => {}) };
}
function fakeBilling(overrides: Partial<SubscriptionBilling> = {}): SubscriptionBilling {
  return { setSubscriptionAutoRenew: vi.fn(async () => {}), ...overrides };
}
const run = (store = fakeStore(), billing = fakeBilling(), userId: string | null = "u1", autoRenew = false) =>
  setAutoRenew({ store, billing, today: TODAY }, { userId, membershipId: "m1", autoRenew });

describe("setAutoRenew", () => {
  it("asks Stripe to cancel at the period end, then records it so her account shows it at once", async () => {
    const store = fakeStore();
    const billing = fakeBilling();
    expect(await run(store, billing, "u1", false)).toBe("updated");
    expect(store.findOwnSubscription).toHaveBeenCalledWith("u1", "m1");
    expect(billing.setSubscriptionAutoRenew).toHaveBeenCalledWith("sub_1", false);
    expect(store.saveAutoRenew).toHaveBeenCalledWith("sub_1", false);
  });

  it("turns it back on the same way", async () => {
    const store = fakeStore();
    const billing = fakeBilling();
    expect(await run(store, billing, "u1", true)).toBe("updated");
    expect(billing.setSubscriptionAutoRenew).toHaveBeenCalledWith("sub_1", true);
    expect(store.saveAutoRenew).toHaveBeenCalledWith("sub_1", true);
  });

  it("refuses a caller who is not signed in", async () => {
    const billing = fakeBilling();
    expect(await run(fakeStore(), billing, null)).toBe("unauthenticated");
    expect(billing.setSubscriptionAutoRenew).not.toHaveBeenCalled();
  });

  it("refuses a membership that is not hers or does not exist", async () => {
    const billing = fakeBilling();
    expect(await run(fakeStore(null), billing)).toBe("not_found");
    expect(billing.setSubscriptionAutoRenew).not.toHaveBeenCalled();
  });

  it("refuses what is not an active subscription: prepaid, refunded or already ended", async () => {
    const billing = fakeBilling();
    const cases: OwnSubscription[] = [
      { ...SUBSCRIPTION, paymentType: "card" },
      { ...SUBSCRIPTION, subscriptionId: null },
      { ...SUBSCRIPTION, status: "refunded" },
      { ...SUBSCRIPTION, endsOn: "2026-12-09" },
    ];
    for (const found of cases) expect(await run(fakeStore(found), billing)).toBe("not_active");
    expect(billing.setSubscriptionAutoRenew).not.toHaveBeenCalled();
  });

  it("records nothing when Stripe fails, so the page never claims a change that did not happen", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const store = fakeStore();
    const billing = fakeBilling({ setSubscriptionAutoRenew: vi.fn(async () => { throw new Error("stripe down"); }) });
    expect(await run(store, billing)).toBe("unavailable");
    expect(store.saveAutoRenew).not.toHaveBeenCalled();
  });

  it("reports unavailable when storage fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const failing: SubscriptionStore = { findOwnSubscription: vi.fn(async () => { throw new Error("db down"); }), saveAutoRenew: vi.fn(async () => {}) };
    expect(await run(failing)).toBe("unavailable");
  });
});
