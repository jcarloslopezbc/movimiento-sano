import { headers } from "next/headers";
import { connection } from "next/server";

import { createRateLimiter } from "@/features/auth/application/rate-limiter";
import { startGuestCheckout } from "@/features/enrollment/application/guest-checkout";
import { createSupabaseGuestOfferCatalog } from "@/features/enrollment/infrastructure/supabase-guest-offer-catalog";
import { createStripePaymentGateway, DEFAULT_LANDING_URL, readStripeEnv } from "@/features/enrollment/infrastructure/stripe-payment-gateway";
import { checkoutIpFrom } from "@/shared/infrastructure/supabase/auth-credentials";
import { createServiceSupabase } from "@/shared/infrastructure/supabase/service";

// Guest checkout of the launch (odd/tasks/app-launch-sale.md T2, T6, S6): the landing card form
// posts the plan and, since T6, no longer the email — Stripe Checkout collects it on the payment
// page (an optional email is still accepted). The app opens a Stripe Checkout priced from the
// database and answers a 303 redirect to it (JSON `{ url }` for a fetch client). No session is
// required: the proxy only protects /app and /admin.
export async function POST(request: Request) {
  await connection();
  const landingUrl = readStripeEnv()?.landingUrl ?? DEFAULT_LANDING_URL;
  const json = (request.headers.get("accept") ?? "").includes("application/json");
  const reject = (code: string, status = 400) =>
    json
      ? Response.json({ error: code }, { status })
      : new Response(null, { status: 303, headers: { Location: `${landingUrl}/lanzamiento?error=${code}` } });

  // At most 10 checkouts per visitor IP and hour (in-memory fixed window, like the sign-up limit).
  // Behind the landing nginx proxy the real client is `X-Client-IP` (set from $remote_addr);
  // otherwise the last X-Forwarded-For entry, the one Traefik appends; without one, no limit.
  const requestHeaders = await headers();
  const ip = checkoutIpFrom(requestHeaders.get("x-forwarded-for"), requestHeaders.get("x-client-ip"));
  if (ip && !GUEST_CHECKOUTS_PER_IP.tryAcquire(ip)) {
    console.error(`Guest checkout rate limit reached for ${ip}`);
    return reject("intentos", 429);
  }

  const env = readStripeEnv();
  if (!env?.appUrl) {
    console.error("Guest checkout is not configured: set STRIPE_SECRET_KEY and APP_URL");
    return reject("no_disponible", 503);
  }

  const fields = await readFields(request);
  const result = await startGuestCheckout(
    {
      catalog: createSupabaseGuestOfferCatalog(createServiceSupabase()),
      gateway: createStripePaymentGateway(env),
      successUrl: `${landingUrl}/lanzamiento/gracias`,
      cancelUrl: `${landingUrl}/lanzamiento?pago=cancelado`,
    },
    { email: fields.email, plan: fields.plan },
  );

  if (result.status === "redirect") {
    return json ? Response.json({ url: result.url }) : new Response(null, { status: 303, headers: { Location: result.url } });
  }
  return reject(result.status === "invalid_email" ? "correo" : result.status === "invalid_plan" ? "plan" : "no_disponible");
}

// At most 10 guest checkouts per visitor IP and hour on this server.
const GUEST_CHECKOUTS_PER_IP = createRateLimiter({ limit: 10, windowMs: 60 * 60 * 1000 });

// The form posts urlencoded fields (email optional since T6); a fetch client may post JSON.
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
