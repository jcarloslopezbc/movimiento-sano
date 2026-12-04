# enrollment

Buying an offer of a program (`odd/tasks/e3-payments.md`, spec §5.1): a signed-in student pays one `program_offers` row by card through Stripe Checkout, and the verified webhook grants her next block range. She can also pay by bank transfer: staff confirm it and it is granted by the same rule. (The admin screens and manual grants are separate tasks of E3.)

- `domain/checkout.ts`: `CheckoutOffer`, `toCents` (Stripe takes centavos), `CompletedCheckout`, `paidTheOfferPrice` (amount and currency must match the offer, R1-001).
- `application/`: ports `EnrollmentRepository` and `PaymentGateway` (Stripe stays behind it, spec §2); `startCardCheckout` (`unauthenticated`, `not_on_sale`, `nothing_to_buy`, `unavailable`, or `redirect` with the Checkout URL; price, title and access come from the stored offer, never from the caller); `receivePaymentEvent` (signature, paid only, amount check; storage errors throw so Stripe retries).
- `infrastructure/`: `createStripePaymentGateway` (one-time card payment in MXN, session tagged with `client_reference_id` and metadata `user_id` / `offer_id`), `readStripeEnv`, `createSupabaseEnrollmentRepository(client)` (student client for checkout; service client in the webhook, which calls `record_checkout`).
- `ui/`: `startCardCheckoutAction(offerId)` (server action; redirects to Stripe; success URL `/app/compra/exito?session_id={CHECKOUT_SESSION_ID}`, cancel URL `/app/compra/cancelada`, pages built by the student screens) and `handleStripeWebhook`, used by `src/app/api/stripe/webhook/route.ts`.

Webhook answers: 400 bad or missing signature; 500 when this side failed (Stripe retries); 200 otherwise. A paid session whose amount, currency, buyer or offer does not check out grants nothing, is logged for a staff refund and still gets 200 (a retry would not change the answer). Idempotency lives in the database (`record_checkout`, keyed by the session id).

Environment (server-only, see `.env.example`): `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `APP_URL`, `SUPABASE_SECRET_KEY` (webhook only). Locally: `stripe listen --forward-to localhost:3000/api/stripe/webhook` prints the `whsec_...` to use.

## Student screens (T4)

- `domain/storefront.ts`: pure presentation (`formatPrice` es-MX, `presentOffer`: blocks included counted from her next block like `grant_payment`, `blockStatusLabel`, `transferRefusalMessage`).
- `application/request-transfer.ts` (`unauthenticated`, `disabled`, `not_on_sale`, `nothing_to_buy`, `unavailable` or the new reference) and `application/read-purchase.ts` (her transfer plus the bank details, shown only while it is pending and the administrator keeps transfers enabled; whether her card payment is recorded yet). The repository adds `readStorefront`, `requestTransfer`, `getTransfer`, `getTransferAccount`, `getCardPayment`; `request_transfer` errors map through `transferRefusalReason`.
- `ui/purchase-actions.ts` and `ui/purchase-buttons.tsx`: "Pagar con tarjeta" (`startCardCheckoutAction`) and, when transfers are enabled, "Pagar por transferencia".
- Pages under `src/app/app/compra`: `/app/compra` (offers per program and, for programs she is enrolled in, each block as available, bought but not yet open, or not bought), `/app/compra/transferencia/[reference]`, `/app/compra/exito`, `/app/compra/cancelada`. The student home links to `/app/compra`.

Programs before the first purchase: a student sees a `programs` row only once enrolled (RLS), so the storefront also reads `storefront_programs()` (title and `months_per_period` of published programs with an active offer, `supabase/migrations/20261204150000_storefront_programs.sql`). The generic heading and period wording remain only as a fallback.

Transfer email: when she requests a transfer she also gets the CLABE, bank, recipient, amount and reference by email (`TransferMailer` port, Resend REST adapter `infrastructure/resend-transfer-mailer.ts`, one email per reference through Resend's idempotency key). Env: `RESEND_API_KEY` (sending-only key for the verified domain `mail.lauravizcaya.com`), optional `TRANSFER_EMAIL_FROM` (default `Movimiento Sano <pagos@mail.lauravizcaya.com>`). Without the key nothing is sent and the page alone shows the details; a failed send is logged and never fails the request. Resend's free plan (100 emails/day) is shared with the Supabase Auth codes.
