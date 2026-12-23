import { beforeEach, describe, expect, it, vi } from "vitest";

// The sale notices are wired in the route (the webhook use cases stay untouched), so this test
// drives the repository the route hands to the handler and asserts what was notified afterwards.
vi.mock("next/server", () => ({
  connection: vi.fn(async () => {}),
  // after() runs its callback after the response; in the test it runs right away.
  after: vi.fn((action: () => Promise<void>) => {
    void action();
  }),
}));

const mocks = vi.hoisted(() => {
  const mocks = {
    sendNotification: vi.fn(async (..._args: unknown[]) => {}),
    sendStaffNotification: vi.fn(async (..._args: unknown[]) => {}),
    notify: vi.fn(async (_deps: unknown, request: { kind: string; data: unknown; recipients: string[]; dedupKey: string }) => {
      await mocks.sendNotification({ kind: request.kind, data: request.data, recipients: request.recipients, dedupKey: request.dedupKey });
      return { notifications: 1, deliveries: 0 };
    }),
    repository: {
      recordCheckout: vi.fn(async () => {}),
      recordGuestCheckout: vi.fn(async () => {}),
      recordMembershipCheckout: vi.fn(async () => {}),
      recordSubscriptionInvoice: vi.fn(async () => {}),
      getMembershipBySubscription: vi.fn(async () => null as { userId: string; planTitle: string | null } | null),
    },
    reviews: { recordReviewPayment: vi.fn(async () => {}) },
    // Scripted read-backs: one payments row and one membership_payments row per test.
    paymentRow: null as unknown,
    membershipRow: null as unknown,
    // The event the (mocked) Stripe gateway reports to the real webhook handler; null = nothing
    // of ours (an unsigned delivery answers 400 before the event is ever read).
    gatewayEvent: null as unknown,
    authUsers: new Map<string, string | null>(),
    handlerDeps: null as unknown,
  };
  const gateway = {
    parseWebhook: vi.fn((_rawBody: string, signature: string | null) => {
      if (signature === null) return { status: "invalid_signature" } as const;
      return { status: "event", event: mocks.gatewayEvent ?? { type: "ignored" } };
    }),
  };
  // Same object (never a spread copy): the tests assign `mocks.gatewayEvent` and the gateway
  // closure above must see it.
  return Object.assign(mocks, { gateway });
});

vi.mock("@/shared/infrastructure/supabase/service", () => ({
  createServiceSupabase: vi.fn(() => ({
    from: (table: string) => {
      const chain: Record<string, unknown> = {};
      for (const method of ["select", "eq"]) chain[method] = () => chain;
      chain.maybeSingle = async () => ({ data: table === "payments" ? mocks.paymentRow : table === "membership_payments" ? mocks.membershipRow : null, error: null });
      return chain;
    },
    auth: {
      admin: {
        getUserById: async (id: string) => ({ data: { user: mocks.authUsers.has(id) ? { email: mocks.authUsers.get(id) } : null } }),
      },
    },
  })),
}));

vi.mock("@/features/notifications/infrastructure/server-notifications", () => ({
  sendNotification: mocks.sendNotification,
  sendStaffNotification: mocks.sendStaffNotification,
  createPushSender: vi.fn(() => null),
}));

vi.mock("@/features/notifications/application/notify", () => ({ notify: mocks.notify }));

vi.mock("@/features/notifications/application/dispatch", () => ({
  dispatchDue: vi.fn(async () => ({ sent: 0, retried: 0, failed: 0, dropped: 0 })),
}));

vi.mock("@/features/notifications/infrastructure/supabase-notification-store", () => ({
  createSupabaseNotificationStore: vi.fn(() => ({})),
}));

vi.mock("@/features/enrollment/infrastructure/stripe-payment-gateway", () => ({
  readStripeEnv: vi.fn(() => ({ secretKey: "sk_test_x", webhookSecret: "whsec_x", appUrl: "https://app.example", landingUrl: "https://www.lauravizcaya.com" })),
  createStripePaymentGateway: vi.fn(() => mocks.gateway),
  DEFAULT_LANDING_URL: "https://www.lauravizcaya.com",
}));
vi.mock("@/features/enrollment/infrastructure/resend-transfer-mailer", () => ({ readResendEnv: vi.fn(() => null) }));
vi.mock("@/features/enrollment/infrastructure/resend-guest-purchase-mailer", () => ({ createResendGuestPurchaseMailer: vi.fn(() => null) }));
vi.mock("@/features/enrollment/infrastructure/supabase-enrollment-repository", () => ({
  createSupabaseEnrollmentRepository: vi.fn(() => mocks.repository),
}));
vi.mock("@/features/technique-review/infrastructure/supabase-review-payments", () => ({
  createReviewPaymentRecorder: vi.fn(() => mocks.reviews),
}));
vi.mock("server-only", () => ({}));

// The handler runs for real (the webhook use cases stay untouched, the route is what is wired),
// with the deps the route built, so the failed-charge test can drive the whole POST.
vi.mock("@/features/enrollment/ui/stripe-webhook", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/features/enrollment/ui/stripe-webhook")>();
  return {
    handleStripeWebhook: vi.fn(async (request: Request, deps: Parameters<typeof actual.handleStripeWebhook>[1]) => {
      mocks.handlerDeps = deps;
      return actual.handleStripeWebhook(request, deps);
    }),
  };
});

const { POST } = await import("./route");

type PaymentRow = {
  id: string;
  status: string;
  user_id: string | null;
  email: string | null;
  amount_mxn: number | string;
  programs: { title: string } | null;
};

function paidProgramRow(overrides: Partial<PaymentRow> = {}): PaymentRow {
  return { id: "pay-1", status: "paid", user_id: "user-1", email: null, amount_mxn: "899.00", programs: { title: "Sistema Fuerza Progresiva" }, ...overrides };
}

async function postWebhook(withSignature = false) {
  return POST(
    new Request("https://app.example/api/stripe/webhook", {
      method: "POST",
      body: "{}",
      headers: withSignature ? { "stripe-signature": "t=1,v1=fake" } : {},
    }),
  );
}

describe("POST /api/stripe/webhook — sale and payment notices", () => {
  it("notifies staff of a paid program checkout and the buyer her confirmed payment", async () => {
    mocks.paymentRow = paidProgramRow();
    mocks.authUsers.set("user-1", "ana@correo.com");
    await postWebhook();
    const deps = mocks.handlerDeps as { repository: { recordCheckout: (checkout: unknown) => Promise<void> } };
    await deps.repository.recordCheckout({ sessionId: "cs_1", userId: "user-1", offerId: "offer-1", amountMxn: 899, paid: true });

    expect(mocks.sendStaffNotification).toHaveBeenCalledTimes(1);
    expect(mocks.sendStaffNotification).toHaveBeenCalledWith({
      kind: "staff.sale",
      data: { program: "Sistema Fuerza Progresiva", amount: "$899.00", email: "ana@correo.com" },
      dedupKey: "sale:pay-1",
    });
    expect(mocks.sendNotification).toHaveBeenCalledTimes(1);
    expect(mocks.sendNotification).toHaveBeenCalledWith({
      kind: "student.payment_confirmed",
      data: { program: "Sistema Fuerza Progresiva" },
      recipients: ["user-1"],
      dedupKey: "payment-confirmed:pay-1",
    });
  });

  it("labels a guest checkout like the payments screen does, without a student notice", async () => {
    mocks.paymentRow = paidProgramRow({ user_id: null, email: "ana@correo.com" });
    await postWebhook();
    const deps = mocks.handlerDeps as { repository: { recordGuestCheckout: (checkout: unknown) => Promise<void> } };
    await deps.repository.recordGuestCheckout({ sessionId: "cs_1", email: "ana@correo.com", offerId: "offer-1", amountMxn: 899, paid: true });

    expect(mocks.sendStaffNotification).toHaveBeenCalledWith({
      kind: "staff.sale",
      data: { program: "Sistema Fuerza Progresiva", amount: "$899.00", email: "ana@correo.com (Invitada sin cuenta)" },
      dedupKey: "sale:pay-1",
    });
    expect(mocks.sendNotification).not.toHaveBeenCalled();
  });

  it("notifies a paid membership checkout by its plan title", async () => {
    mocks.membershipRow = { id: "mpay-1", status: "paid", user_id: "user-1", amount_mxn: "499.00", membership_plans: { title: "Membresía mensual" } };
    mocks.authUsers.set("user-1", "ana@correo.com");
    await postWebhook();
    const deps = mocks.handlerDeps as { repository: { recordMembershipCheckout: (checkout: unknown) => Promise<void> } };
    await deps.repository.recordMembershipCheckout({ sessionId: "cs_2", userId: "user-1", priceId: "price-1", amountMxn: 499, paid: true });

    expect(mocks.sendStaffNotification).toHaveBeenCalledWith({
      kind: "staff.sale",
      data: { program: "Membresía mensual", amount: "$499.00", email: "ana@correo.com" },
      dedupKey: "sale:mpay-1",
    });
    expect(mocks.sendNotification).toHaveBeenCalledWith({
      kind: "student.payment_confirmed",
      data: { program: "Membresía mensual" },
      recipients: ["user-1"],
      dedupKey: "payment-confirmed:mpay-1",
    });
  });

  it("notifies a paid subscription invoice the same way, keyed by the payment row the invoice id names", async () => {
    mocks.membershipRow = { id: "mpay-2", status: "paid", user_id: "user-1", amount_mxn: "499.00", membership_plans: { title: "Membresía mensual" } };
    mocks.authUsers.set("user-1", "ana@correo.com");
    await postWebhook();
    const deps = mocks.handlerDeps as { repository: { recordSubscriptionInvoice: (invoice: unknown) => Promise<void> } };
    await deps.repository.recordSubscriptionInvoice({ invoiceId: "in_1", subscriptionId: "sub_1", customerId: "cus_1", userId: "user-1", priceId: "price-1", amountMxn: 499, periodEnd: "2027-01-01" });

    expect(mocks.sendStaffNotification).toHaveBeenCalledWith({
      kind: "staff.sale",
      data: { program: "Membresía mensual", amount: "$499.00", email: "ana@correo.com" },
      dedupKey: "sale:mpay-2",
    });
    expect(mocks.sendNotification).toHaveBeenCalledWith({
      kind: "student.payment_confirmed",
      data: { program: "Membresía mensual" },
      recipients: ["user-1"],
      dedupKey: "payment-confirmed:mpay-2",
    });
  });

  it("reuses the same dedup key when Stripe replays the event", async () => {
    mocks.paymentRow = paidProgramRow();
    mocks.authUsers.set("user-1", "ana@correo.com");
    await postWebhook();
    const deps = mocks.handlerDeps as { repository: { recordCheckout: (checkout: unknown) => Promise<void> } };
    const checkout = { sessionId: "cs_1", userId: "user-1", offerId: "offer-1", amountMxn: 899, paid: true };
    await deps.repository.recordCheckout(checkout);
    await deps.repository.recordCheckout(checkout);

    expect(mocks.sendStaffNotification).toHaveBeenCalledTimes(2);
    expect(mocks.sendStaffNotification.mock.calls.every((call) => (call as unknown as [{ dedupKey: string }])[0].dedupKey === "sale:pay-1")).toBe(true);
  });

  it("stays silent for a payment the database did not pay or cannot be read back", async () => {
    mocks.paymentRow = paidProgramRow({ status: "failed" });
    await postWebhook();
    const deps = mocks.handlerDeps as { repository: { recordCheckout: (checkout: unknown) => Promise<void> } };
    await deps.repository.recordCheckout({ sessionId: "cs_1", userId: "user-1", offerId: "offer-1", amountMxn: 899, paid: true });
    expect(mocks.sendStaffNotification).not.toHaveBeenCalled();
    expect(mocks.sendNotification).not.toHaveBeenCalled();

    // A read-back failure must never fail the webhook (Stripe would retry a recorded payment).
    mocks.paymentRow = null;
    await deps.repository.recordCheckout({ sessionId: "cs_1", userId: "user-1", offerId: "offer-1", amountMxn: 899, paid: true });
    expect(mocks.sendStaffNotification).not.toHaveBeenCalled();
  });
});

describe("POST /api/stripe/webhook — failed membership charge (T8: S1)", () => {
  const failedEvent = { type: "subscription_invoice_failed", invoice: { invoiceId: "in_fail_1", subscriptionId: "sub_1", customerId: "cus_1" } };

  beforeEach(() => {
    mocks.sendNotification.mockClear();
    mocks.sendStaffNotification.mockClear();
    mocks.gatewayEvent = failedEvent;
    mocks.repository.getMembershipBySubscription.mockResolvedValue(null);
  });

  it("answers 200 and records exactly one notice per invoice for the membership owner", async () => {
    mocks.repository.getMembershipBySubscription.mockResolvedValue({ userId: "user-1", planTitle: "Membresía mensual" });
    const response = await postWebhook(true);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ received: true, outcome: "recorded" });
    expect(mocks.repository.getMembershipBySubscription).toHaveBeenCalledWith("sub_1");
    expect(mocks.sendNotification).toHaveBeenCalledTimes(1);
    expect(mocks.sendNotification).toHaveBeenCalledWith({
      kind: "student.membership_payment_failed",
      data: { plan: "Membresía mensual" },
      recipients: ["user-1"],
      dedupKey: "membership-invoice-failed:in_fail_1",
    });

    // Stripe retries the delivery and repeats the failed attempt while the card keeps failing: the
    // dedup key per invoice is what keeps all of them at one notice.
    await postWebhook(true);
    expect(mocks.sendNotification).toHaveBeenCalledTimes(2);
    const keys = mocks.sendNotification.mock.calls.map((call) => (call as unknown as [{ dedupKey: string }])[0].dedupKey);
    expect(keys).toEqual(["membership-invoice-failed:in_fail_1", "membership-invoice-failed:in_fail_1"]);
  });

  it("answers 500 when the notice could not be recorded so Stripe retries", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.repository.getMembershipBySubscription.mockResolvedValue({ userId: "user-1", planTitle: "Membresía mensual" });
    mocks.notify.mockRejectedValueOnce(new Error("store down"));
    const response = await postWebhook(true);
    expect(response.status).toBe(500);
    spy.mockRestore();
  });

  it("stays silent when no membership matches the subscription", async () => {
    const response = await postWebhook(true);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ received: true, outcome: "ignored" });
    expect(mocks.repository.getMembershipBySubscription).toHaveBeenCalledWith("sub_1");
    expect(mocks.sendNotification).not.toHaveBeenCalled();
  });
});
