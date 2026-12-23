import { type CompletedMembershipCheckout, type CompletedGuestCheckout, type FailedSubscriptionInvoice, type PaidSubscriptionInvoice, paidTheQuotedPrice } from "../domain/checkout";
import { accessToday } from "@/features/workout-session/domain/today";
import { CheckoutRejectedError, type EnrollmentRepository, type GuestPurchaseMailer, type MembershipPaymentFailedNotifier, type PaymentGateway, type ReviewPaymentRecorder } from "./ports";

export type ReceiveOutcome = "invalid_signature" | "recorded" | "ignored" | "not_paid" | "unknown_offer" | "amount_mismatch" | "rejected" | "unclaimable";

// Handles one provider webhook (S3). Verifies the signature, and grants only a paid session whose
// amount is the price quoted when the session was created (R1-001). Storage failures throw so the caller answers 5xx and the
// provider retries; replays are safe because the database is idempotent per session id.
export async function receivePaymentEvent(
  deps: { repository: EnrollmentRepository; gateway: PaymentGateway; reviews: ReviewPaymentRecorder; guests?: GuestPurchaseMailer; notices?: MembershipPaymentFailedNotifier },
  rawBody: string,
  signature: string | null,
): Promise<ReceiveOutcome> {
  const parsed = deps.gateway.parseWebhook(rawBody, signature);
  if (parsed.status === "invalid_signature") return "invalid_signature";
  if (parsed.event.type === "review_checkout_completed") {
    const review = parsed.event.checkout;
    if (!review.paid) return "not_paid";
    if (!paidTheQuotedPrice(review)) {
      console.error(
        `Stripe session ${review.sessionId} paid ${review.amountCents} ${review.currency} for a review, quoted ${review.quotedCents} mxn; nothing recorded, refund it`,
      );
      return "amount_mismatch";
    }
    await deps.reviews.recordReviewPayment({ sessionId: review.sessionId, userId: review.userId, amountCents: review.amountCents });
    return "recorded";
  }
  if (parsed.event.type === "subscription_invoice_paid") return receiveSubscriptionInvoice(deps.repository, parsed.event.invoice);
  if (parsed.event.type === "subscription_invoice_failed") return receiveSubscriptionInvoiceFailed(deps, parsed.event.invoice);
  if (parsed.event.type === "guest_checkout_completed") return receiveGuestCheckout(deps, parsed.event.checkout);
  if (parsed.event.type === "guest_checkout_unclaimable") {
    console.error(
      `Stripe session ${parsed.event.sessionId} completed as a guest purchase without any buyer email; nothing recorded, refund it`,
    );
    return "unclaimable";
  }
  if (parsed.event.type === "subscription_auto_renew") {
    await deps.repository.setSubscriptionAutoRenew(parsed.event.subscriptionId, parsed.event.autoRenew);
    return "recorded";
  }
  if (parsed.event.type === "membership_checkout_completed") return receiveMembershipCheckout(deps.repository, parsed.event.checkout);
  if (parsed.event.type !== "checkout_completed") return "ignored";

  const { checkout } = parsed.event;
  if (!checkout.paid) return "not_paid";

  const offer = await deps.repository.getOffer(checkout.offerId);
  if (!offer) {
    console.error(`Stripe session ${checkout.sessionId} paid for an unknown offer ${checkout.offerId}; nothing granted, refund it`);
    return "unknown_offer";
  }
  if (!paidTheQuotedPrice(checkout)) {
    console.error(
      `Stripe session ${checkout.sessionId} paid ${checkout.amountCents} ${checkout.currency}, quoted ${checkout.quotedCents} mxn; nothing granted, refund it`,
    );
    return "amount_mismatch";
  }

  try {
    await deps.repository.recordCheckout({
      sessionId: checkout.sessionId,
      userId: checkout.userId,
      offerId: offer.id,
      amountMxn: checkout.amountCents / 100,
      paid: true,
    });
  } catch (error) {
    if (!(error instanceof CheckoutRejectedError)) throw error;
    console.error(`Stripe session ${checkout.sessionId} was refused by the database; nothing granted, refund it`, error.message);
    return "rejected";
  }
  return "recorded";
}

// A paid guest session bought on the landing (odd/tasks/app-launch-sale.md T2): the same quoted
// price rule as a signed-in checkout, but the payment keeps no user and grants nothing; the
// enrollment comes later, when she signs in with the payment email (claim_guest_payments, T3).
// After recording it, the steps email goes out; its failure is logged, never a webhook failure.
async function receiveGuestCheckout(
  deps: { repository: EnrollmentRepository; guests?: GuestPurchaseMailer },
  checkout: CompletedGuestCheckout,
): Promise<ReceiveOutcome> {
  if (!checkout.paid) return "not_paid";

  const offer = await deps.repository.getOffer(checkout.offerId);
  if (!offer) {
    console.error(`Stripe session ${checkout.sessionId} paid for an unknown offer ${checkout.offerId}; nothing recorded, refund it`);
    return "unknown_offer";
  }
  if (!paidTheQuotedPrice(checkout)) {
    console.error(
      `Stripe session ${checkout.sessionId} paid ${checkout.amountCents} ${checkout.currency} for a guest purchase, quoted ${checkout.quotedCents} mxn; nothing recorded, refund it`,
    );
    return "amount_mismatch";
  }

  try {
    await deps.repository.recordGuestCheckout({
      sessionId: checkout.sessionId,
      email: checkout.buyerEmail,
      offerId: offer.id,
      amountMxn: Math.round(checkout.amountCents / 100),
      paid: true,
    });
  } catch (error) {
    if (!(error instanceof CheckoutRejectedError)) throw error;
    console.error(`Stripe session ${checkout.sessionId} was refused by the database; nothing granted, refund it`, error.message);
    return "rejected";
  }

  await sendGuestPurchaseSteps(deps, checkout, offer);
  return "recorded";
}

// The steps email (T2). Without a mailer (no RESEND_API_KEY) it is skipped with a log; a sending
// failure is logged and never fails the webhook, and Resend's idempotency key makes a replayed
// event within 24 h return the first send instead of a duplicate.
async function sendGuestPurchaseSteps(
  deps: { repository: EnrollmentRepository; guests?: GuestPurchaseMailer },
  checkout: CompletedGuestCheckout,
  offer: { title: string; programId: string },
): Promise<void> {
  const mailer = deps.guests;
  if (!mailer) {
    console.error(`No mailer configured: the steps email of guest purchase ${checkout.sessionId} was not sent`);
    return;
  }
  const program = await deps.repository.getProgram(offer.programId).catch((error) => {
    console.error(`Could not read the program of guest purchase ${checkout.sessionId}`, error instanceof Error ? error.message : error);
    return null;
  });
  const accessFrom = program?.accessFrom ?? null;
  const startsOn = accessFrom && accessFrom > accessToday() ? accessFrom : undefined;
  try {
    await mailer.sendPurchaseSteps({
      to: checkout.buyerEmail,
      sessionId: checkout.sessionId,
      offerTitle: offer.title,
      programTitle: program?.title ?? null,
      amountMxn: Math.round(checkout.amountCents / 100),
      ...(startsOn ? { startsOn } : {}),
    });
  } catch (error) {
    console.error(`Could not send the steps email of guest purchase ${checkout.sessionId}`, error instanceof Error ? error.message : error);
  }
}

// A paid prepaid membership session (odd/tasks/e18-membership.md S3): same outcomes and the same
// idempotency (per session id, in the database) as a program checkout.
async function receiveMembershipCheckout(repository: EnrollmentRepository, checkout: CompletedMembershipCheckout): Promise<ReceiveOutcome> {
  if (!checkout.paid) return "not_paid";

  const price = await repository.getMembershipPrice(checkout.priceId);
  if (!price) {
    console.error(`Stripe session ${checkout.sessionId} paid for an unknown membership price ${checkout.priceId}; nothing granted, refund it`);
    return "unknown_offer";
  }
  if (!paidTheQuotedPrice(checkout)) {
    console.error(
      `Stripe session ${checkout.sessionId} paid ${checkout.amountCents} ${checkout.currency} for a membership, quoted ${checkout.quotedCents} mxn; nothing granted, refund it`,
    );
    return "amount_mismatch";
  }

  try {
    await repository.recordMembershipCheckout({
      sessionId: checkout.sessionId,
      userId: checkout.userId,
      priceId: price.id,
      amountMxn: checkout.amountCents / 100,
      paid: true,
    });
  } catch (error) {
    if (!(error instanceof CheckoutRejectedError)) throw error;
    console.error(`Stripe session ${checkout.sessionId} was refused by the database; nothing granted, refund it`, error.message);
    return "rejected";
  }
  return "recorded";
}

// A charge Stripe could not collect (push-notifications T8: S1): the student has to update her
// card, so the owner of the membership the subscription belongs to gets the urgent notice. The
// owner is found by `memberships.stripe_subscription_id`; a subscription of another integration
// matches no membership and is dropped. The notice call can never fail the webhook: Stripe would
// retry an already delivered warning, and the dedup key per invoice makes the retry harmless.
async function receiveSubscriptionInvoiceFailed(
  deps: { repository: EnrollmentRepository; notices?: MembershipPaymentFailedNotifier },
  invoice: FailedSubscriptionInvoice,
): Promise<ReceiveOutcome> {
  const membership = await deps.repository.getMembershipBySubscription(invoice.subscriptionId);
  if (!membership) return "ignored";
  const notices = deps.notices;
  if (!notices) {
    console.error(`No notifier wired: the failed-charge notice of invoice ${invoice.invoiceId} was not sent`);
    return "ignored";
  }
  try {
    await notices.membershipPaymentFailed({ invoiceId: invoice.invoiceId, userId: membership.userId, plan: membership.planTitle ?? "Tu membresía" });
  } catch (error) {
    console.error(`Could not record the failed-charge notice of invoice ${invoice.invoiceId}`, error);
  }
  return "recorded";
}

// A paid invoice of a membership subscription (odd/tasks/e18-membership.md S4): the amount must be the
// price quoted when the subscription was created, in MXN. Idempotent per invoice id, in the
// database. A subscription that stops paying produces no invoice, so nothing extends its access.
async function receiveSubscriptionInvoice(repository: EnrollmentRepository, invoice: PaidSubscriptionInvoice): Promise<ReceiveOutcome> {
  if (!paidTheQuotedPrice(invoice)) {
    console.error(
      `Stripe invoice ${invoice.invoiceId} paid ${invoice.amountCents} ${invoice.currency} for a membership subscription, quoted ${invoice.quotedCents} mxn; nothing granted, refund it`,
    );
    return "amount_mismatch";
  }

  try {
    await repository.recordSubscriptionInvoice({
      invoiceId: invoice.invoiceId,
      subscriptionId: invoice.subscriptionId,
      customerId: invoice.customerId,
      userId: invoice.userId,
      priceId: invoice.priceId,
      amountMxn: invoice.amountCents / 100,
      periodEnd: invoice.periodEnd,
    });
  } catch (error) {
    if (!(error instanceof CheckoutRejectedError)) throw error;
    console.error(`Stripe invoice ${invoice.invoiceId} was refused by the database; nothing granted, refund it`, error.message);
    return "rejected";
  }
  return "recorded";
}
