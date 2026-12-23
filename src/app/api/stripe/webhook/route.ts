import { after, connection } from "next/server";

import { formatPrice } from "@/features/enrollment/domain/storefront";
import { createStripePaymentGateway, readStripeEnv } from "@/features/enrollment/infrastructure/stripe-payment-gateway";
import { createResendGuestPurchaseMailer } from "@/features/enrollment/infrastructure/resend-guest-purchase-mailer";
import { readResendEnv } from "@/features/enrollment/infrastructure/resend-transfer-mailer";
import type { EnrollmentRepository, MembershipPaymentFailedNotifier } from "@/features/enrollment/application/ports";
import { createSupabaseEnrollmentRepository } from "@/features/enrollment/infrastructure/supabase-enrollment-repository";
import { handleStripeWebhook } from "@/features/enrollment/ui/stripe-webhook";
import { dispatchDue } from "@/features/notifications/application/dispatch";
import { notify } from "@/features/notifications/application/notify";
import { createPushSender, sendNotification, sendStaffNotification } from "@/features/notifications/infrastructure/server-notifications";
import { createSupabaseNotificationStore } from "@/features/notifications/infrastructure/supabase-notification-store";
import { createReviewPaymentRecorder } from "@/features/technique-review/infrastructure/supabase-review-payments";
import { createServiceSupabase } from "@/shared/infrastructure/supabase/service";
import type { SupabaseClient } from "@supabase/supabase-js";

// Stripe calls this with each event (spec §5.1 step 2). Configure the endpoint in the Stripe
// dashboard (or `stripe listen --forward-to localhost:3000/api/stripe/webhook`) for
// `checkout.session.completed`, `invoice.paid`, `invoice.payment_failed`,
// `customer.subscription.updated` and `customer.subscription.deleted` (membership subscriptions,
// odd/tasks/e18-membership.md S4; the failed-charge event is what reaches the student, T8), and set
// STRIPE_WEBHOOK_SECRET to its signing secret. Guest card purchases from the landing
// (odd/tasks/app-launch-sale.md T2) arrive on the same endpoint and record a payment without a user.
export async function POST(request: Request) {
  await connection();
  const env = readStripeEnv();
  if (!env?.webhookSecret) {
    console.error("Stripe webhook is not configured: set STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET");
    return new Response("Webhook not configured", { status: 500 });
  }
  const service = createServiceSupabase();
  // The steps email of a guest purchase (odd/tasks/app-launch-sale.md T2); without Resend or the
  // app URL the webhook skips it (the receive use case logs the skip).
  const resend = readResendEnv();
  const guests = resend && env.appUrl ? createResendGuestPurchaseMailer(resend, `${env.appUrl}/registro`) : undefined;
  return handleStripeWebhook(request, {
    gateway: createStripePaymentGateway(env),
    repository: withSaleNotices(createSupabaseEnrollmentRepository(service), service),
    reviews: createReviewPaymentRecorder(service),
    guests,
    notices: membershipPaymentFailedNotifier(),
  });
}

// The failed charge of a card-recurring membership (T8: S1): the student has to act on her card, so
// the notice is urgent and deduped per invoice — Stripe retries the delivery and repeats the failed
// attempt while the card keeps failing, and the dedup key records one notice for all of them. Here
// a persistence failure must REACH the webhook (500 -> Stripe retries; the dedup key makes the
// retry harmless), so the record goes through notify() with the throwing store instead of the
// never-fails sale-notice path; only the push dispatch after the response is best effort.
function membershipPaymentFailedNotifier(): MembershipPaymentFailedNotifier {
  return {
    async membershipPaymentFailed({ invoiceId, userId, plan }) {
      const store = createSupabaseNotificationStore();
      await notify(
        { store },
        {
          kind: "student.membership_payment_failed",
          data: { plan },
          recipients: [userId],
          dedupKey: `membership-invoice-failed:${invoiceId}`,
        },
      );
      after(async () => {
        try {
          const sender = createPushSender();
          if (sender) await dispatchDue({ store, sender });
        } catch (error) {
          console.error("[notifications] immediate dispatch failed", error);
        }
      });
    },
  };
}

// The recorded payment row behind a session or invoice id, plus the pieces the notices need.
type RecordedPayment = {
  id: string;
  status: string;
  user_id: string | null;
  email: string | null;
  amount_mxn: number | string;
  title: string;
};

// Buyer label exactly as /admin/pagos shows it (payment-data.ts): her account email when the
// payment has a user, else the guest email she paid with, else "account deleted". `user_emails`
// is staff-only, so the webhook reads the account email through the service client's admin API.
async function buyerEmail(service: SupabaseClient, userId: string): Promise<string | null> {
  try {
    const { data } = await service.auth.admin.getUserById(userId);
    return (data?.user?.email ?? null) || null;
  } catch {
    return null;
  }
}

async function readProgramPayment(service: SupabaseClient, sessionId: string): Promise<RecordedPayment | null> {
  const { data, error } = await service
    .from("payments")
    .select("id, status, user_id, email, amount_mxn, programs(title)")
    .eq("provider_session_id", sessionId)
    .maybeSingle();
  if (error) throw new Error(`Could not read back the payment of ${sessionId}: ${error.message}`, { cause: error });
  const row = data as { id: string; status: string; user_id: string | null; email: string | null; amount_mxn: number | string; programs: { title: string } | null } | null;
  if (!row) return null;
  return { ...row, title: row.programs?.title ?? "Programa" };
}

async function readMembershipPayment(service: SupabaseClient, providerRef: string): Promise<RecordedPayment | null> {
  const { data, error } = await service
    .from("membership_payments")
    .select("id, status, user_id, amount_mxn, membership_plans(title)")
    .eq("provider_ref", providerRef)
    .maybeSingle();
  if (error) throw new Error(`Could not read back the membership payment of ${providerRef}: ${error.message}`, { cause: error });
  const row = data as { id: string; status: string; user_id: string | null; amount_mxn: number | string; membership_plans: { title: string } | null } | null;
  if (!row) return null;
  return { ...row, email: null, title: row.membership_plans?.title ?? "Programa" };
}

// The sale reached the money (paid, or paid while nothing was left to buy): staff get the sale
// notice, and the buyer her confirmed payment when the row belongs to an account. Both keys are
// per payment id, so a replayed event dedupes instead of a second notice (push-notifications S2).
async function notifySale(service: SupabaseClient, payment: RecordedPayment): Promise<void> {
  // Only money the app actually received: a paid record never lands on the row of a failed
  // (rejected) payment, but a replayed event can, and that is not a sale.
  if (payment.status !== "paid" && payment.status !== "unfulfilled") return;
  const buyer = payment.user_id
    ? ((await buyerEmail(service, payment.user_id)) ?? payment.user_id)
    : payment.email
      ? `${payment.email} (Invitada sin cuenta)`
      : "Cuenta borrada";
  const data = { program: payment.title, amount: formatPrice(Number(payment.amount_mxn)), email: buyer };
  await sendStaffNotification({ kind: "staff.sale", data, dedupKey: `sale:${payment.id}` });
  if (payment.user_id && payment.status === "paid") {
    await sendNotification({
      kind: "student.payment_confirmed",
      data: { program: payment.title },
      recipients: [payment.user_id],
      dedupKey: `payment-confirmed:${payment.id}`,
    });
  }
}

// The read-back and the notices run after the awaited write, on the success path only, and can
// never turn a recorded payment into a webhook failure (Stripe would retry it, push-notifications S5).
async function noticeAfter<T extends unknown[]>(action: (...args: T) => Promise<void>, ...args: T): Promise<void> {
  try {
    await action(...args);
  } catch (error) {
    console.error("[notifications] failed after recording the payment", error);
  }
}

// Wraps the enrollment repository so every paid record the webhook makes also fires the sale
// notices, without touching the payment use cases themselves. The other methods pass through.
function withSaleNotices(repository: EnrollmentRepository, service: SupabaseClient): EnrollmentRepository {
  const record = async (payment: RecordedPayment | null): Promise<void> => {
    if (!payment) return;
    await notifySale(service, payment);
  };
  return {
    ...repository,
    recordCheckout: async (checkout) => {
      await repository.recordCheckout(checkout);
      await noticeAfter(async () => record(await readProgramPayment(service, checkout.sessionId)));
    },
    recordGuestCheckout: async (checkout) => {
      await repository.recordGuestCheckout(checkout);
      await noticeAfter(async () => record(await readProgramPayment(service, checkout.sessionId)));
    },
    recordMembershipCheckout: async (checkout) => {
      await repository.recordMembershipCheckout(checkout);
      await noticeAfter(async () => record(await readMembershipPayment(service, checkout.sessionId)));
    },
    recordSubscriptionInvoice: async (invoice) => {
      await repository.recordSubscriptionInvoice(invoice);
      await noticeAfter(async () => record(await readMembershipPayment(service, invoice.invoiceId)));
    },
  };
}
