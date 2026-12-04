import { vi } from "vitest";

import type { CheckoutOffer } from "../domain/checkout";
import type { EnrollmentRepository, PaymentGateway } from "./ports";

export const OFFER: CheckoutOffer = { id: "offer-1", programId: "program-1", title: "Year", priceMxn: 1999.9, accessMonths: 12, isActive: true };

export function fakeEnrollmentRepository(overrides: Partial<EnrollmentRepository> = {}): EnrollmentRepository {
  return {
    getOffer: vi.fn(async () => OFFER),
    nextPurchasableBlock: vi.fn(async () => 1),
    recordCheckout: vi.fn(async () => {}),
    ...overrides,
  };
}

export function fakePaymentGateway(overrides: Partial<PaymentGateway> = {}): PaymentGateway {
  return {
    createCheckoutSession: vi.fn(async () => ({ url: "https://checkout.example/session" })),
    parseWebhook: vi.fn(() => ({ status: "event", event: { type: "ignored" } }) as const),
    ...overrides,
  };
}
