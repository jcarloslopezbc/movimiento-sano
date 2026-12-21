import { describe, expect, it, vi } from "vitest";

import { OFFER } from "./fake-gateway.test-support";
import { startGuestCheckout } from "./guest-checkout";

type Deps = Parameters<typeof startGuestCheckout>[0];

function deps(overrides: { catalog?: Deps["catalog"]; gateway?: unknown; successUrl?: string; cancelUrl?: string } = {}): Deps {
  return {
    catalog: overrides.catalog ?? { findLaunchOffer: vi.fn(async () => OFFER) },
    gateway: (overrides.gateway ?? { createGuestCheckoutSession: vi.fn(async () => ({ url: "https://pay.example/cs_1" })) }) as Deps["gateway"],
    successUrl: overrides.successUrl ?? "https://app.example/gracias",
    cancelUrl: overrides.cancelUrl ?? "https://www.landing.example/lanzamiento?pago=cancelado",
  };
}

describe("startGuestCheckout", () => {
  it("opens the Stripe checkout of the launch offer for the plan, with the normalized email", async () => {
    const d = deps();
    const result = await startGuestCheckout(d, { email: "  ANA@Correo.com ", plan: "block" });
    expect(result).toEqual({ status: "redirect", url: "https://pay.example/cs_1" });
    expect(d.catalog.findLaunchOffer).toHaveBeenCalledWith("block");
    expect(d.gateway.createGuestCheckoutSession).toHaveBeenCalledWith({
      email: "ana@correo.com",
      offer: OFFER,
      successUrl: "https://app.example/gracias",
      cancelUrl: "https://www.landing.example/lanzamiento?pago=cancelado",
    });
  });

  it("opens the checkout without an email when the form sends none (T6: Stripe collects it)", async () => {
    const d = deps();
    const result = await startGuestCheckout(d, { email: "", plan: "block" });
    expect(result).toEqual({ status: "redirect", url: "https://pay.example/cs_1" });
    expect(d.catalog.findLaunchOffer).toHaveBeenCalledWith("block");
    expect(d.gateway.createGuestCheckoutSession).toHaveBeenCalledWith({
      email: null,
      offer: OFFER,
      successUrl: "https://app.example/gracias",
      cancelUrl: "https://www.landing.example/lanzamiento?pago=cancelado",
    });
  });

  it("still refuses a malformed email when one is sent", async () => {
    const d = deps();
    for (const email of ["ana", "ana@correo", "ana @correo.com"]) {
      expect(await startGuestCheckout(d, { email, plan: "block" })).toEqual({ status: "invalid_email" });
    }
    expect(d.catalog.findLaunchOffer).not.toHaveBeenCalled();
    expect(d.gateway.createGuestCheckoutSession).not.toHaveBeenCalled();
  });

  it("answers invalid_plan for a plan that is not block or full, and asks the catalog for the whole program when the plan is full", async () => {
    const d = deps();
    for (const plan of ["", "todo", "BLOCK", "full "] as unknown as string[]) {
      expect(await startGuestCheckout(d, { email: "ana@correo.com", plan })).toEqual({ status: "invalid_plan" });
    }
    expect(d.catalog.findLaunchOffer).not.toHaveBeenCalled();
    expect(d.gateway.createGuestCheckoutSession).not.toHaveBeenCalled();
    await startGuestCheckout(d, { email: "ana@correo.com", plan: "full" });
    expect(d.catalog.findLaunchOffer).toHaveBeenCalledWith("full");
  });

  it("answers not_on_sale when the program or the offer is not on sale", async () => {
    const d = deps({ catalog: { findLaunchOffer: vi.fn(async () => null) } });
    expect(await startGuestCheckout(d, { email: "ana@correo.com", plan: "full" })).toEqual({ status: "not_on_sale" });
    expect(d.gateway.createGuestCheckoutSession).not.toHaveBeenCalled();
  });

  it("answers unavailable when Stripe or storage fails", async () => {
    const failing = deps({
      gateway: { createGuestCheckoutSession: vi.fn(async () => { throw new Error("stripe down"); }) },
    });
    expect(await startGuestCheckout(failing, { email: "ana@correo.com", plan: "block" })).toEqual({ status: "unavailable" });
    const brokenCatalog = deps({
      catalog: { findLaunchOffer: vi.fn(async () => { throw new Error("db down"); }) },
    });
    expect(await startGuestCheckout(brokenCatalog, { email: "ana@correo.com", plan: "block" })).toEqual({ status: "unavailable" });
  });
});
