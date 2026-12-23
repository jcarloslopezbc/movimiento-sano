import type { CheckoutOffer, MembershipCheckoutPrice, PaymentEvent } from "../domain/checkout";
import type { PaymentStatus, Storefront, TransferAccount, TransferPayment, TransferRefusal } from "../domain/storefront";

// What the enrollment use cases need from storage (Supabase in production).
// Reads and writes throw when storage fails.
export interface EnrollmentRepository {
  // The offer whether or not it is on sale (check `isActive`); null when it does not exist or
  // the caller may not see it (a student sees only active offers of published programs).
  getOffer(offerId: string): Promise<CheckoutOffer | null>;
  // First block the caller can still buy in the program; null when nothing is left to buy.
  nextPurchasableBlock(programId: string): Promise<number | null>;
  // Records a Checkout Session and grants it when paid; safe to repeat for the same session.
  recordCheckout(checkout: { sessionId: string; userId: string; offerId: string; amountMxn: number; paid: boolean }): Promise<void>;
  // Records a guest Checkout Session (the buyer is her email, no user yet, nothing granted; the
  // enrollment is created by `claim_guest_payments` after she signs in, odd/tasks/app-launch-sale.md
  // T2, T3). Safe to repeat for the same session. Throws `CheckoutRejectedError` when the database
  // refuses it for good.
  recordGuestCheckout(checkout: { sessionId: string; email: string; offerId: string; amountMxn: number; paid: boolean }): Promise<void>;
  // The program's title and its optional "access from" date; null when unknown.
  getProgram(programId: string): Promise<{ title: string; accessFrom: string | null } | null>;
  // Offers on sale, her next block and her block status per program (student client).
  /** The storefront as `userId` sees it (her enrollments, her purchases that start later). */
  readStorefront(userId: string): Promise<Storefront>;
  // Creates (or returns the one already pending for) her bank transfer of an offer; throws
  // `TransferRefusedError` when the database refuses it.
  requestTransfer(offerId: string): Promise<TransferPayment>;
  // Her own transfer by reference; null when it does not exist or is not hers.
  getTransfer(userId: string, reference: string): Promise<TransferPayment | null>;
  // The bank details, only while transfers are enabled and complete; null otherwise.
  getTransferAccount(): Promise<TransferAccount | null>;
  // Her card payment of a Checkout session (a program or a membership); null until the webhook
  // records it.
  getCardPayment(userId: string, sessionId: string): Promise<{ status: PaymentStatus; kind: "program" | "membership"; startsOn?: string } | null>;
  // A membership price whether or not it is on sale (check `isActive`); null when it does not
  // exist or the caller may not see it.
  getMembershipPrice(priceId: string): Promise<MembershipCheckoutPrice | null>;
  // Records a prepaid membership Checkout Session and grants it when paid; safe to repeat for the
  // same session. Throws `CheckoutRejectedError` when the database refuses it for good.
  recordMembershipCheckout(checkout: { sessionId: string; userId: string; priceId: string; amountMxn: number; paid: boolean }): Promise<void>;
  // Creates (or returns the one already pending for) her bank transfer of a membership price;
  // throws `TransferRefusedError` when the database refuses it.
  requestMembershipTransfer(priceId: string): Promise<TransferPayment>;
  // Records one paid invoice of a membership subscription (service role); safe to repeat for the
  // same invoice. Throws `CheckoutRejectedError` when the database refuses it for good.
  recordSubscriptionInvoice(invoice: {
    invoiceId: string;
    subscriptionId: string;
    customerId: string | null;
    userId: string;
    priceId: string;
    amountMxn: number;
    periodEnd: string;
  }): Promise<void>;
  // Marks whether a subscription renews (service role); an unknown subscription is ignored.
  setSubscriptionAutoRenew(subscriptionId: string, autoRenew: boolean): Promise<void>;
  // The membership a subscription belongs to, with its plan title (service role in the webhook);
  // null when no membership of the app uses it (another integration's subscription).
  getMembershipBySubscription(subscriptionId: string): Promise<{ userId: string; planTitle: string | null } | null>;
}

export class TransferRefusedError extends Error {
  constructor(readonly reason: TransferRefusal) {
    super(`The transfer was refused: ${reason}`);
    this.name = "TransferRefusedError";
  }
}

export type CheckoutSessionRequest = {
  userId: string;
  offer: CheckoutOffer;
  successUrl: string;
  cancelUrl: string;
};

// A guest card checkout (odd/tasks/app-launch-sale.md T2, T6): the buyer is her email — from the
// form, or collected by Stripe Checkout when the form sent none — and there is no user id yet; the
// price still comes only from the stored offer.
export type GuestCheckoutSessionRequest = {
  // Null when the form sent none: Stripe Checkout collects the email on its payment page.
  email: string | null;
  offer: CheckoutOffer;
  successUrl: string;
  cancelUrl: string;
};

export type ReviewCheckoutSessionRequest = {
  userId: string;
  priceMxn: number;
  successUrl: string;
  cancelUrl: string;
};

export type MembershipCheckoutSessionRequest = {
  userId: string;
  price: MembershipCheckoutPrice;
  successUrl: string;
  cancelUrl: string;
};

export type MembershipSubscriptionSessionRequest = MembershipCheckoutSessionRequest;

export type WebhookParse = { status: "invalid_signature" } | { status: "event"; event: PaymentEvent };

// The payment provider (Stripe, spec §2). Use cases never see its SDK.
export interface PaymentGateway {
  // Starts a hosted card checkout; throws when the provider is unavailable.
  createCheckoutSession(request: CheckoutSessionRequest): Promise<{ url: string }>;
  // Starts a hosted card checkout for a guest buying on the landing
  // (odd/tasks/app-launch-sale.md T2); throws when the provider is unavailable.
  createGuestCheckoutSession(request: GuestCheckoutSessionRequest): Promise<{ url: string }>;
  // Starts a hosted card checkout for one technique review (odd/tasks/e15-technique-review.md S3).
  createReviewCheckoutSession(request: ReviewCheckoutSessionRequest): Promise<{ url: string }>;
  // Starts a hosted card checkout for one prepaid membership price (odd/tasks/e18-membership.md S3).
  createMembershipCheckoutSession(request: MembershipCheckoutSessionRequest): Promise<{ url: string }>;
  // Starts a hosted card checkout that subscribes her to one auto-renewing membership price
  // (odd/tasks/e18-membership.md S4).
  createMembershipSubscriptionSession(request: MembershipSubscriptionSessionRequest): Promise<{ url: string }>;
  // Turns the renewal of a subscription off (it ends when the paid period does) or back on.
  setSubscriptionAutoRenew(subscriptionId: string, autoRenew: boolean): Promise<void>;
  // Verifies the provider's signature over the raw body and reads the event.
  parseWebhook(rawBody: string, signature: string | null): WebhookParse;
}

// The database refused a checkout for good (invalid or contradictory data): retrying cannot help,
// so the webhook answers 2xx and staff refund it.
export class CheckoutRejectedError extends Error {
  constructor(reason: string, options?: ErrorOptions) {
    super(`The checkout was refused: ${reason}`, options);
    this.name = "CheckoutRejectedError";
  }
}

// Sends the student the failed-charge notice of her membership (push-notifications T8: S1). The
// webhook route wires it (the notice kind, the dedup key and the recipients are wiring, not
// payment logic); a recording failure is logged there and never reaches the payment response.
export interface MembershipPaymentFailedNotifier {
  membershipPaymentFailed(notice: { invoiceId: string; userId: string; plan: string }): Promise<void>;
}

// Sends the student the details she needs to make her transfer (S4: "enviarle la informacion por
// correo"). Throws when the email could not be sent.
export interface TransferMailer {
  sendTransferInstructions(instructions: { to: string; reference: string; amountMxn: number; account: TransferAccount; startsOn?: string }): Promise<void>;
}

// Sends a guest buyer the details she needs to make her transfer on the landing
// (odd/tasks/app-launch-sale.md T6). Throws when the email could not be sent.
export interface GuestTransferMailer {
  sendTransferInstructions(instructions: {
    to: string;
    reference: string;
    amountMxn: number;
    account: TransferAccount;
    // The landing instructions page for the reference (`/lanzamiento/transferencia?ref=`).
    instructionsUrl: string;
    // The day her purchase starts when that is still ahead (a pre-sale).
    startsOn?: string;
  }): Promise<void>;
}

// Sends the post-payment steps of a guest purchase (odd/tasks/app-launch-sale.md T2): thanks, what
// she bought, when her access starts and how to create the account with the payment email. Throws
// when the email could not be sent; the webhook logs it and still answers 2xx (the payment is
// already recorded). An absent mailer (no RESEND_API_KEY) skips it silently.
export interface GuestPurchaseMailer {
  // The mailer is built with the register URL (`APP_URL/registro`) and the Resend env.
  sendPurchaseSteps(email: {
    to: string;
    sessionId: string;
    offerTitle: string;
    programTitle: string | null;
    amountMxn: number;
    startsOn?: string;
  }): Promise<void>;
}

// Records a paid technique review (odd/tasks/e15-technique-review.md S1). Safe to repeat for the
// same session; throws when storage fails so the webhook answers 5xx and the provider retries.
export interface ReviewPaymentRecorder {
  recordReviewPayment(payment: { sessionId: string; userId: string; amountCents: number }): Promise<void>;
}
