import { type CompletedMembershipCheckout, type PaidSubscriptionInvoice, paidTheQuotedPrice } from "../domain/checkout";
import { CheckoutRejectedError, type EnrollmentRepository, type PaymentGateway, type ReviewPaymentRecorder } from "./ports";

export type ReceiveOutcome = "invalid_signature" | "recorded" | "ignored" | "not_paid" | "unknown_offer" | "amount_mismatch" | "rejected";

// Handles one provider webhook (S3). Verifies the signature, and grants only a paid session whose
// amount is the price quoted when the session was created (R1-001). Storage failures throw so the caller answers 5xx and the
// provider retries; replays are safe because the database is idempotent per session id.
export async function receivePaymentEvent(
  deps: { repository: EnrollmentRepository; gateway: PaymentGateway; reviews: ReviewPaymentRecorder },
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
