Objective: E3 Enrollment & payments (spec §11: "Stripe Checkout, webhooks, OXXO, manual grants, drip"; OXXO replaced by bank transfer, L9-L11): a signed-in student buys an offer of a program (`program_offers`, E2) by card through Stripe Checkout (the verified webhook grants her next block range) or by bank transfer (the admin confirms it), and the coach grants enrollments by hand.
Branch: `feat/e3-payments`. Delivery: work-unit commits, chained PRs if the running count passes ~400 lines (ask-on-risk). Tests: vitest, pgTAP (`supabase test db`), Playwright e2e.
Context: spec §2 (payments row), §4.2, §5.1-§5.2; `odd/tasks/e2-sale-periods.md` (offers, ranges, L6 advisories A2-A5).

## Specs

- S1: Sign-in before paying (L2: "Sesión antes de pagar (Recommended)"): the student signs in (magic link) before Checkout; the purchase is tied to her `user_id` and always starts at her next purchasable block (`next_purchasable_block`). No guest checkout and no account matching by email. This replaces the §5.1 step "create auth user if absent".
- S2: Stripe Checkout, one-time payment in MXN, cards only (L11: OXXO removed). The price, the periods and the access months come from the chosen `program_offers` row on the server, never from the client.
- S3: Webhook (spec §5.1 step 2): signature verified; idempotent on `payments.provider_event_id`; `checkout.session.completed` grants the enrollment (block range from the purchase, `ends_on` = start + the offer's access months, E2 S5) and records the payment.
- S4: Bank transfer (L9: "Hay que contemplar el pago por trasnferencia pero para esto seria enviarle la ifnormacion por correo o mostrarlo los datos de la cuenta clabe, banco y destinatario, esto deberia ser configurable por el administrador"; L10: "Admin confirma en panel (Recommended)"): the student picks an offer and transfer; a `pending` payment with a unique reference (for the transfer concept) is created; she sees the CLABE, bank and recipient plus the reference, and gets them by email; the admin sees pending transfers and marks one received (grants with the same rule as a card: next block range, the offer's access months) or rejected. A pending transfer grants nothing.
- S5: Manual grants (spec §5.1 step 4: "Manual grant from admin (`source = manual`) for in-clinic patients and comps"): the coach grants, pauses, expires or refunds an enrollment and sets its drip override (`unlock_offset`, spec §5.2).
- S6: Drip (spec §5.2) already lives in SQL (E2); E3 keeps it and shows each student her block status.
- S8: The admin configures the transfer details (CLABE, bank, recipient) in the panel (L9: "esto deberia ser configurable por el administrador").
- S7: E2 advisories (`odd/tasks/e2-sale-periods.md` L6): A2 purchases insert their range from `next_purchasable_block`, never overlapping; A3 an offer larger than the program is refused when it is saved (not at purchase); A4 a student whose enrollment expired can buy again (renewal); A5 `program_is_published` must not reveal unpublished ids.
- Assumptions (not asked): the webhook is a Next.js route handler behind a `PaymentGateway` port (spec §2: "Keep behind a `PaymentGateway` port"), not a Supabase Edge Function (D1); the grant runs in one SQL function callable only by the service role; prices stay `numeric(10, 2)` MXN as in `program_offers` (Stripe gets cents).

## Tasks

| ID | Specs | Route | Status | Commit |
| --- | --- | --- | --- | --- |
| T1 | S3 S7 | inline | done (L5-L8) | 3b9c13b, 7b4db9e, 78f8e4e |
| T1b | S4 S8 | inline | open | |
| T2 | S1 S2 | inline | open | |
| T3 | S3 | inline | open | |
| T4 | S1 S4 S6 | inline | open | |
| T5 | S4 S5 S8 | inline | open | |
| T6 | S1-S7 | inline | open | |

- T1: database: `payments` table, a purchase-grant function (service role only, idempotent, range from `next_purchasable_block`, `pending` → `active`), manual grant/status changes for staff, A3-A5 fixes; pgTAP. Risk: items 1-2.
- T1b: database for transfers: `payments.provider` 'stripe' or 'transfer', a unique transfer reference, the student requests a transfer of an offer (one pending per student and offer), staff confirm (grant through `grant_payment`) or reject; transfer details settings (staff write, signed-in read). Risk: item 2.
- T2: feature `enrollment` (spec §3.3): domain, `PaymentGateway` port, Stripe adapter, checkout server action for a signed-in student. Needs the Stripe test secret key in `.env.local` (cards only). Risk: items 2 and 5 (new dependency `stripe`).
- T3: webhook route handler: signature check, idempotency, `checkout.session.completed` (paid); compares `amount_total` with the session it created (R1-001). Risk: item 2.
- T4: student screens: offers of a program, pay by card or transfer, success page, transfer instructions page (details + reference) with its email, block status. e2e with a fake gateway.
- T5: admin screens: transfer details settings, pending transfers (received / rejected), manual grants and enrollment status. Risk: item 2 (staff-only actions).
- T6: docs (spec §4.2, §5.1, feature README), confirmation email if Resend is configured.

Route evidence: sequential slices sharing the schema; no parallel units, no writer trigger → inline. Forecast ≈1500+ authored lines → chained PRs. External dependency: Stripe test key (T2-T4); Resend key for the transfer email (T4/T6).

## Log
- L1 (2026-12-03, user): "empecemos con E3"
- L2 (2026-12-03, user, on whether the student signs in before paying or buys as a guest): "Sesión antes de pagar (Recommended)".
- L3: D1 webhook as a Next.js route handler: it lives with the rest of the app (same port/adapter, vitest, one deploy on Coolify); a Supabase Edge Function would add a second runtime (Deno) and deploy path for one endpoint. Revisit only if the app host cannot receive Stripe's calls.
- L4 (2026-12-03, user, on where a purchase starts when the student has no current access): "Sigue donde se quedó". A purchase always continues after the last block bought, expired ones included; a student who bought all 12 blocks cannot buy the program again (manual grant or another program). A4 resolved by this rule: no change to `next_purchasable_block`.
- L5: T1 design (`supabase/migrations/20261204120000_payments.sql`). Deviations from spec §4.2/§5.1, recorded: (a) idempotency is keyed by the Checkout session id (`payments.provider_session_id unique`), so every event about one session (completed, async succeeded, async failed) is idempotent and ordered by state (pending → paid/failed/unfulfilled, never back); no `raw jsonb` (no personal data stored); (b) an unpaid OXXO voucher is a `pending` payment with no enrollment, so it grants nothing and does not reserve blocks; the range is taken when it is paid, under a per-user-and-program lock (A2); a paid checkout with nothing left is `unfulfilled` for a staff refund; (c) the payment copies the offer's periods and access months; (d) `next_block_for(user, program)` is the single rule; `next_purchasable_block` calls it (now security definer, same answer). A3: triggers refuse an offer, or a months-per-period change, that sells more than 12 blocks. A5 accepted: `program_is_published` reveals one boolean for an unguessable uuid. Manual grants (S5) already work through the staff policy on `enrollments`; T5 is screens only.
- L6: T1 checks: RED observed (37 planned, 3 ran: missing functions), GREEN `supabase/tests/payments.test.sql` 37/37, full pgTAP 258 (9 files). Risk: item 2 (service-role-only grant functions, new RLS) → independent verifier.
- L7: Independent verifier of 3b9c13b: S3, S4, S7 met, no blockers (privileges, RLS, replays, state order, ranges, caps, A3 triggers probed; live two-session race not run, lock reasoning checked). Advisories fixed with regression tests: `grant_payment` grants only a pending payment (a direct second call changed a paid one to unfulfilled); `record_checkout` refuses a null buyer with 22004. Advisory kept: a paid event after a failed voucher stays failed (Stripe sends none; documented in the function comment). pgTAP 260 pass. Scratch /tmp/tmp.NSMQkQByx2 removed.
- L8: Native review of cfaaf29..7b4db9e (lenses risk, reliability; consent granted by the user): approved, acknowledged (lineage review-30201eeb61be1b7d, authority burned). Advisory findings handled in the next commit: R3-001 (warning) a voucher paid after its buyer was deleted (`user_id` set null) now ends `unfulfilled` instead of failing the insert (the fix's RED was reasoned, not observed: the old code hit the not-null `enrollments.user_id`); R3-003 test for growing an existing offer past 12 blocks; R3-004 test that refunded and pending enrollments do not move the next purchase; R3-002 documented (later events match by session id only). R1-001 (check the paid amount against the offer price) goes to T3: the webhook compares Stripe's `amount_total` with the session it created. pgTAP 264 pass.
- L9 (2026-12-03, user): "Si tengo una cuenta de prueba en stripe, seria solo para pago con tarjeta. Hay que contemplar el pago por trasnferencia pero para esto seria enviarle la ifnormacion por correo o mostrarlo los datos de la cuenta clabe, banco y destinatario, esto deberia ser configurable por el administrador". New requirement: bank transfer payment with admin-configurable CLABE, bank and recipient, shown to the student and/or sent by email. Open: how a transfer becomes access, and whether OXXO stays.
- L10 (2026-12-03, user, on how a transfer becomes access): "Admin confirma en panel (Recommended)".
- L11 (2026-12-03, user, on OXXO): "Quitar OXXO (Recommended)". Stripe takes cards only; cash is covered by the transfer. S2 and S4 rewritten; T1b added; T3-T5 adjusted. T1's pending state (S4 of T1, async voucher) now serves transfers; its Stripe async path stays harmless (cards are paid at completion).
