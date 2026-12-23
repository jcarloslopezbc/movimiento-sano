import { vi } from "vitest";

import type { CheckoutOffer, MembershipCheckoutPrice } from "../domain/checkout";
import type { EnrollmentRepository, PaymentGateway } from "./ports";

export const OFFER: CheckoutOffer = { id: "offer-1", programId: "program-1", title: "Year", priceMxn: 1999.9, accessMonths: 12, isActive: true };

export const MEMBERSHIP_PRICE: MembershipCheckoutPrice = {
  id: "price-1",
  planId: "plan-1",
  planTitle: "Membresía Completa",
  period: "monthly",
  paymentType: "card",
  priceMxn: 299.5,
  isActive: true,
};

export function fakeEnrollmentRepository(overrides: Partial<EnrollmentRepository> = {}): EnrollmentRepository {
  return {
    getOffer: vi.fn(async () => OFFER),
    nextPurchasableBlock: vi.fn(async () => 1),
    recordCheckout: vi.fn(async () => {}),
    recordGuestCheckout: vi.fn(async () => {}),
    getProgram: vi.fn(async () => ({ title: "Programa", accessFrom: null as string | null })),
    readStorefront: vi.fn(async () => ({ transfersEnabled: false, programs: [], plans: [] })),
    requestTransfer: vi.fn(async () => ({ reference: "MS-ABCD1234", amountMxn: OFFER.priceMxn, status: "pending" as const })),
    getTransfer: vi.fn(async () => null),
    getTransferAccount: vi.fn(async () => null),
    getCardPayment: vi.fn(async () => null),
    getMembershipPrice: vi.fn(async () => MEMBERSHIP_PRICE),
    recordMembershipCheckout: vi.fn(async () => {}),
    requestMembershipTransfer: vi.fn(async () => ({ reference: "MS-ABCD1234", amountMxn: MEMBERSHIP_PRICE.priceMxn, status: "pending" as const })),
    recordSubscriptionInvoice: vi.fn(async () => {}),
    setSubscriptionAutoRenew: vi.fn(async () => {}),
    getMembershipBySubscription: vi.fn(async () => null as { userId: string; planTitle: string | null } | null),
    ...overrides,
  };
}

export function fakePaymentGateway(overrides: Partial<PaymentGateway> = {}): PaymentGateway {
  return {
    createCheckoutSession: vi.fn(async () => ({ url: "https://checkout.example/session" })),
    createGuestCheckoutSession: vi.fn(async () => ({ url: "https://checkout.example/guest" })),
    createReviewCheckoutSession: vi.fn(async () => ({ url: "https://checkout.example/review" })),
    createMembershipCheckoutSession: vi.fn(async () => ({ url: "https://checkout.example/membership" })),
    createMembershipSubscriptionSession: vi.fn(async () => ({ url: "https://checkout.example/subscription" })),
    setSubscriptionAutoRenew: vi.fn(async () => {}),
    parseWebhook: vi.fn(() => ({ status: "event", event: { type: "ignored" } }) as const),
    ...overrides,
  };
}
