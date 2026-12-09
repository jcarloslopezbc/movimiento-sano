import { describe, expect, it, vi } from "vitest";

import type { ReviewCheckoutGateway, ReviewSettingsReader } from "./ports";
import { startReviewCheckout } from "./start-review-checkout";

function deps(settings: Awaited<ReturnType<ReviewSettingsReader["read"]>> = { priceMxn: 350, isActive: true }) {
  const gateway: ReviewCheckoutGateway = { createReviewCheckoutSession: vi.fn(async () => ({ url: "https://checkout.example/cs" })) };
  const reader: ReviewSettingsReader = { read: vi.fn(async () => settings) };
  return { settings: reader, gateway, successUrl: "https://app.example/ok", cancelUrl: "https://app.example/no" };
}

describe("startReviewCheckout", () => {
  it("sends a signed-in student to a card checkout at the stored price", async () => {
    const d = deps();
    expect(await startReviewCheckout(d, { userId: "user-1" })).toEqual({ status: "redirect", url: "https://checkout.example/cs" });
    expect(d.gateway.createReviewCheckoutSession).toHaveBeenCalledWith({
      userId: "user-1",
      priceMxn: 350,
      successUrl: "https://app.example/ok",
      cancelUrl: "https://app.example/no",
    });
  });

  it("refuses a visitor", async () => {
    const d = deps();
    expect(await startReviewCheckout(d, { userId: null })).toEqual({ status: "unauthenticated" });
    expect(d.gateway.createReviewCheckoutSession).not.toHaveBeenCalled();
  });

  it("refuses while the review is not on sale", async () => {
    const d = deps({ priceMxn: 350, isActive: false });
    expect(await startReviewCheckout(d, { userId: "user-1" })).toEqual({ status: "not_on_sale" });
    expect(d.gateway.createReviewCheckoutSession).not.toHaveBeenCalled();
  });

  it("reports the provider or the settings being unavailable", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await startReviewCheckout(deps(null), { userId: "user-1" })).toEqual({ status: "unavailable" });
    const failing = deps();
    vi.mocked(failing.gateway.createReviewCheckoutSession).mockRejectedValue(new Error("stripe down"));
    expect(await startReviewCheckout(failing, { userId: "user-1" })).toEqual({ status: "unavailable" });
  });
});
