import type { SupabaseClient } from "@supabase/supabase-js";
import { headers } from "next/headers";
import { connection } from "next/server";

import { createRateLimiter } from "@/features/auth/application/rate-limiter";
import { parseEmail } from "@/features/auth/domain/credentials";
import { parseGuestPlan } from "@/features/enrollment/application/guest-checkout";
import { accessToday } from "@/features/workout-session/domain/today";
import { formatPrice } from "@/features/enrollment/domain/storefront";
import { sendStaffNotification } from "@/features/notifications/infrastructure/server-notifications";
import { createSupabaseGuestOfferCatalog } from "@/features/enrollment/infrastructure/supabase-guest-offer-catalog";
import { createResendGuestTransferMailer } from "@/features/enrollment/infrastructure/resend-guest-transfer-mailer";
import { readResendEnv } from "@/features/enrollment/infrastructure/resend-transfer-mailer";
import { readLandingUrl } from "@/features/enrollment/infrastructure/stripe-payment-gateway";
import { checkoutIpFrom } from "@/shared/infrastructure/supabase/auth-credentials";
import { createServiceSupabase } from "@/shared/infrastructure/supabase/service";

// Guest transfer of the launch (odd/tasks/app-launch-sale.md T6, S6): the landing's transfer
// dialog posts the email and the plan; the app records a pending payment under her email (same
// rule as the app's own transfer request, without an account) and answers the landing
// instructions page for the reference (JSON `{ reference }` for a fetch client). No session is
// required: the proxy only protects /app and /admin.
export async function POST(request: Request) {
  await connection();
  const landingUrl = readLandingUrl();
  const json = (request.headers.get("accept") ?? "").includes("application/json");
  const reject = (code: string, status = 400) =>
    json
      ? Response.json({ error: code }, { status })
      : new Response(null, { status: 303, headers: { Location: `${landingUrl}/lanzamiento?error=${code}` } });

  // At most 10 requests per visitor IP and hour (the same limit as the guest card checkout).
  // Behind the landing nginx proxy the real client is `X-Client-IP` (set from $remote_addr);
  // otherwise the last X-Forwarded-For entry, the one Traefik appends; without one, no limit.
  const requestHeaders = await headers();
  const ip = checkoutIpFrom(requestHeaders.get("x-forwarded-for"), requestHeaders.get("x-client-ip"));
  if (ip && !GUEST_TRANSFERS_PER_IP.tryAcquire(ip)) {
    console.error(`Guest transfer rate limit reached for ${ip}`);
    return reject("intentos", 429);
  }

  const fields = await readFields(request);
  const email = parseEmail(fields.email);
  if (!email.ok) return reject("correo");
  const plan = parseGuestPlan(fields.plan);
  if (!plan) return reject("plan");

  try {
    const service = createServiceSupabase();
    const offer = await createSupabaseGuestOfferCatalog(service).findLaunchOffer(plan);
    if (!offer) return reject("no_disponible");

    const { data, error } = await service.rpc("request_guest_transfer", {
      p_offer: offer.id,
      p_email: email.value,
    });
    if (error) {
      // Refused for good (transfers off, or the offer is not on sale); anything else is storage.
      if (error.code === "55000" || error.code === "P0002") return reject("no_disponible");
      console.error(`Could not record the guest transfer of ${email.value}`, error);
      return reject("no_disponible", 503);
    }
    const payment = data as { id: string; provider_session_id: string; amount_mxn: number | string; program_id: string; email: string | null };
    const reference = payment.provider_session_id;
    // The staff notice of the pending transfer to validate (push-notifications S2), keyed by the
    // payment row's id so a repeated request for the same pending payment dedupes. It runs after
    // the row is recorded and can never fail the response (the helpers swallow their own errors).
    await sendStaffNotification({
      kind: "staff.transfer_pending",
      data: { reference, amount: formatPrice(Number(payment.amount_mxn)), email: payment.email ?? "" },
      dedupKey: `transfer-pending:${payment.id}`,
    });
    const instructionsUrl = `${landingUrl}/lanzamiento/transferencia?ref=${reference}`;
    await sendInstructions(service, email.value, {
      reference,
      amountMxn: Number(payment.amount_mxn),
      instructionsUrl,
      programId: payment.program_id,
    });

    return json ? Response.json({ reference }) : new Response(null, { status: 303, headers: { Location: instructionsUrl } });
  } catch (error) {
    console.error("Could not start the guest transfer", error);
    return reject("no_disponible", 503);
  }
}

// At most 10 guest transfers per visitor IP and hour on this server.
const GUEST_TRANSFERS_PER_IP = createRateLimiter({ limit: 10, windowMs: 60 * 60 * 1000 });

// The form posts urlencoded fields; a fetch client may post JSON.
async function readFields(request: Request): Promise<{ email: string; plan: string }> {
  const type = request.headers.get("content-type") ?? "";
  if (type.includes("application/json")) {
    try {
      const body = (await request.json()) as unknown;
      if (body && typeof body === "object" && !Array.isArray(body)) {
        const record = body as Record<string, unknown>;
        return { email: typeof record.email === "string" ? record.email : "", plan: typeof record.plan === "string" ? record.plan : "" };
      }
    } catch {
      // Falls through to empty fields: answered as a validation error below.
    }
    return { email: "", plan: "" };
  }
  const form = await request.formData();
  return { email: String(form.get("email") ?? ""), plan: String(form.get("plan") ?? "") };
}

type GuestInstructions = { reference: string; amountMxn: number; instructionsUrl: string; programId: string };

// The instructions email (T6): without Resend it is skipped with a log (the landing page shows the
// same details); a sending failure is logged and never fails the response, and Resend's
// idempotency key makes a repeated request within 24 h return the first send instead of a duplicate.
async function sendInstructions(service: SupabaseClient, to: string, instructions: GuestInstructions): Promise<void> {
  const resend = readResendEnv();
  if (!resend) {
    console.error(`No mailer configured: the transfer details email of ${instructions.reference} was not sent; they are on the landing page`);
    return;
  }
  try {
    const { data: settings } = await service.from("payment_settings").select("clabe, bank, recipient").maybeSingle();
    const account = settings as { clabe: string | null; bank: string | null; recipient: string | null } | null;
    if (!account?.clabe || !account.bank || !account.recipient) {
      console.error(`No transfer details: the instructions email of ${instructions.reference} was not sent`);
      return;
    }
    const { data: program } = await service.from("programs").select("access_from").eq("id", instructions.programId).maybeSingle();
    const accessFrom = (program as { access_from: string | null } | null)?.access_from ?? null;
    const startsOn = accessFrom && accessFrom > accessToday() ? accessFrom : undefined;
    await createResendGuestTransferMailer(resend).sendTransferInstructions({
      to,
      reference: instructions.reference,
      amountMxn: instructions.amountMxn,
      account: { clabe: account.clabe, bank: account.bank, recipient: account.recipient },
      instructionsUrl: instructions.instructionsUrl,
      ...(startsOn ? { startsOn } : {}),
    });
  } catch (error) {
    console.error(`Could not send the transfer details of ${instructions.reference}`, error instanceof Error ? error.message : error);
  }
}
