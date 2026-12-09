Objective: membership plans that give access to the programs the admin picks while active, sold per period with prices per payment type (prepaid card, transfer, auto-renewing card), alongside per-program purchases.
Branch: `feat/e18-membership` (from `main` 0970309). Delivery: ask-on-risk (forecast ~2,500 authored lines: a stacked chain, one PR per work unit). Runners: vitest, pgTAP `supabase test db`, Playwright (after `pnpm build`).

## Specs

User decisions are quoted in the Log (L1-L4). Assumptions are marked.

- S1 Plans (admin): the admin creates several membership plans ("Varios planes"), each with a title, description, an active flag and the programs it includes ("te dera acceso a todos los que elija el admin").
- S2 Prices (admin): per plan, a price per period (monthly = 1 month, bimonthly = 2, annual = 12; assumption on the month counts) and per payment type: prepaid card, bank transfer, auto-renewing card subscription. Each price can be turned on or off. "dependiendo el tipo de pago pueda tener un precio diferente. Esto debe ser configurable desde el admin".
- S3 Prepaid purchase: card (Stripe Checkout, one-time) or transfer (same reference/confirm flow as programs). A paid prepaid membership is active from the day it is paid, or, when she already has the same plan active, from the day after it ends (it extends; assumption). Ends after its period.
- S4 Subscription: card only, Stripe Checkout `mode: subscription` with the configured price; each paid invoice keeps the membership active until the end of the paid period; she can turn off auto-renew from her account and keeps access until the period ends; a failed renewal ends access when the paid period ends.
- S5 Access: while a membership is active she can start any program of its plan ("siempre y cuando este vigente tu suscripcion"); she may start several. Each program advances from the day she starts it ("Desde que lo empieza", L3). When the membership ends, she loses access to those programs.
- S6 Resume: if the membership lapses and she renews, each started program resumes where she was: the days without membership do not count ("Retoma donde iba", L4).
- S7 Per-program purchases keep working unchanged.
- S8 Student screens: the storefront lists active plans with their price options next to the programs; a "Mis programas" view lets her start or continue the programs of her membership, and Today shows the program she chose to continue (assumption: the latest she started or continued). Her account shows her membership, its end date, and the auto-renew switch.
- S9 Admin screens: plans, their programs and prices; membership payments and pending membership transfers in Pagos.
- S10 Ops: the Stripe webhook endpoint must also receive `invoice.paid` and `customer.subscription.updated` / `customer.subscription.deleted` (a dashboard step for the user); docs updated.

Design (to keep every existing guard unchanged): a member starting a program creates an `enrollments` row (`source = 'membership'`, `membership_id`) whose `ends_on` follows the membership's end. Renewing extends `ends_on`; after a gap, `starts_on` moves forward by the days without membership, so the existing drip (`block_unlocked`, `enrollment_position`, today, progress, alerts) resumes where she was. Membership payments live in their own table (as E15 did), because `payments.program_id` is required.

## Tasks

- [x] T1 S1, S2, S5 DB schema: plans, plan programs, prices, memberships, membership payments, enrollment `membership_id` + source; RLS; pgTAP — route: inline. Risk: items 1, 2 (migration, RLS). Commit 2e1aa16.
- [x] T2 S3, S5, S6 DB functions: grant a prepaid payment (card/transfer), request/confirm/reject a membership transfer, start a program of the plan, extend on renewal with the resume shift; pgTAP — route: inline. Risk: items 1, 2. Commit f315eb2.
- [ ] T3 S1, S2, S9 Admin plans, programs and prices — route: inline (or writer if parallel with T4).
- [ ] T4 S3, S8 Storefront plans + prepaid card and transfer checkout + webhook branch — route: inline (or writer if parallel with T3). Risk: item 3 (webhook contract).
- [ ] T5 S5, S8 "Mis programas" (start/continue) and Today on the chosen program — route: inline.
- [ ] T6 S4, S8, S9 Subscriptions: Stripe subscription checkout, invoice/subscription webhooks, auto-renew switch in her account, admin listing — route: inline. Risk: items 1, 3.
- [ ] T7 S10 Docs (technical spec, enrollment README, ops note for Stripe events) and e2e — route: inline.

## Log

- L1 (2026-12-09, user): "no es solo una guia anual, si no que es una app que podra tener diferentes programas, que puedes pagar por cada uno de ellos o tener la posibilidad de adquirir una menbresia anual y que te dera acceso a todos los que elija el admin, siempre y cuando este vigente tu suscripcion." and "la menbresia puede ser anual, mensual, o bimestral"
- L2 (2026-12-09, user, on how it is charged): "Quiero se pueda ambas, quiza para manejar una estrategia de precios donde dependiendo el tipo de pago pueda tener un precio diferente. Esto debe ser configurable desde el admin" (both prepaid card/transfer and auto-renewing card).
- L3 (2026-12-09, user): progress of each included program: "Desde que lo empieza".
- L4 (2026-12-09, user): "Varios planes"; after a lapse and renewal: "Retoma donde iba".
- L5 (2026-12-09): map (explorer): payments only `stripe|transfer`, `payments.program_id` NOT NULL, one-time Checkout with inline `price_data`, no Stripe customer stored, webhook handles only `checkout.session.completed` (idempotent by `provider_session_id`); E15 technique review = precedent of a non-program purchase in its own table. Access guards and TS repositories all read `enrollments` (active = status active, started, not ended, published; latest started wins). Drip = 28-day blocks from `starts_on` + `unlock_offset`.
- L6 (2026-12-09, user): "sí, arranca con la entrega 1". T1 inline: migration `20261209130000_memberships.sql` (enums membership_period / membership_payment_type, `membership_period_months`, tables membership_plans, membership_plan_programs, membership_prices, memberships, membership_payments, `enrollments.membership_id`, enrollment source `membership`, RLS: staff manage plans/prices, students read active ones and only their own memberships/payments, server writes). RED: `memberships.test.sql` died on missing `membership_plans`; GREEN 32/32; `supabase test db` 28 files / 650, only habits #14 (known). Admin label "Membresía" for the new source; tsc, eslint, vitest coach-admin 61. Independent verifier launched (items 1, 2).
- L7 (2026-12-09): independent verifier T1: PASS, no blockers (RLS: anon has no grants; students read only active plans/prices and own memberships/payments; no writes; helper leaks nothing). Notes for T2: write `amount_mxn` from the quoted price; set `membership_payments.membership_id` on grant; extend-or-create one active membership per user+plan under a row lock; no Stripe customer for prepaid card (add only if needed).
- L8 (2026-12-09): native review (user granted), lenses risk + reliability over b3e5d50..18a4e55 (lineage review-8ae9f3978d8f2485): approved, acknowledged. Next: T2.
- L9 (2026-12-09): T2 inline: migration `20261209140000_membership_grants.sql`: `apply_membership` (extend started programs of the plan; after a gap, starts_on moves by the days without membership), `grant_membership_payment` (from today or the day after the same plan ends), `record_membership_checkout` (prepaid card, idempotent by session), `request/confirm/reject_membership_transfer`, `start_membership_program` (returns any active enrollment of the program; else resumes a lapsed membership enrollment or starts one today, ending with her memberships), `next_block_for` ignores membership enrollments (S7 found while designing), check: membership enrollments carry membership_id and an end. RED: function missing; GREEN `membership-grants.test.sql` 34/34; suite 29 files / 684, only habits #14. Test fixes: today in a temp table (students cannot call access_today), transfers switched off explicitly (local DB keeps e2e settings).
