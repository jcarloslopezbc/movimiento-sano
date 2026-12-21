# Memberships (plans, prepaid and subscriptions)

Spec: `odd/tasks/e18-membership.md`. A membership plan gives access to the programs the admin picks
for as long as the membership is current. It is sold per period (monthly, bimonthly, annual), and
each period can have a different price per payment type:

- **Prepaid card**: one Stripe Checkout payment for one period.
- **Transfer**: one bank transfer for one period, confirmed by staff in **Pagos**.
- **Card with auto-renewal**: a Stripe subscription that charges every period until it is turned off.

Buying the same plan while it is current adds the new period after the current one. A member starts
or continues the programs of her plan in **Mis programas** (`/app/programas`); each program advances
from the day she starts it, and after a lapse she resumes where she was (the days without a
membership do not count).

## 0. Hidden by default: `MEMBERSHIPS_ENABLED`

Memberships are not offered for now. Everything below is hidden unless the server env var
`MEMBERSHIPS_ENABLED` is exactly `true` (read per request; unset or anything else = hidden). Nothing
is deleted: code and data stay.

When hidden: the storefront shows no plans or membership buttons; `/app/programas` and
`/admin/membresias/**` show the not-found screen; Account has no "Mis programas", "Mi membresía" or auto-renew; the
"Mis programas" links of Today are gone; the card success page and the login copy do not mention
memberships; the admin sidebar has no "Membresías" and **Pagos** keeps listing past membership payments
but no pending-transfer forms; the membership purchase, auto-renew and "choose program" server actions
refuse. The Stripe webhook keeps processing membership events, so existing subscriptions do not break.

Known limitation: the SQL RPCs (for example `request_membership_transfer`) stay callable directly with a
student session; the switch hides the product, it is not a database permission. Production has no plans.

## 1. Admin: create a plan

1. Admin → **Membresías** → **Nuevo plan** (it starts off sale).
2. On the plan page: pick the programs it includes, then fill the price grid (period × payment type;
   an empty cell means that option is not sold; minimum 10 MXN, the Stripe minimum).
3. Turn on **A la venta**. The plan appears in the student storefront (`/app/compra`). Transfer
   prices only show while transfers are enabled in **Pagos**.

A plan with memberships cannot be deleted; take it off sale instead (members keep their access).
Removing a program from a plan stops new starts; members who already started it keep it until their
membership ends, and it is not extended when they renew.

## 2. Stripe: webhook events

The webhook endpoint (`/api/stripe/webhook`, signed with `STRIPE_WEBHOOK_SECRET`) must receive these
events, in test mode and in live mode:

| Event | Used for |
| --- | --- |
| `checkout.session.completed` | Program purchases, technique reviews and prepaid memberships (already configured) |
| `invoice.paid` | Each paid subscription period: creates or extends the membership |
| `customer.subscription.updated` | Auto-renewal turned off or on, and ended subscriptions |
| `customer.subscription.deleted` | Ended subscriptions |

Stripe dashboard → **Developers** → **Webhooks** → the endpoint → **Update details** → **Select
events** → add the three new events → **Update endpoint**. No new environment variable is needed.

Prices are created inline at checkout (`price_data`), so there are no Stripe products or prices to
maintain: changing a price in the admin applies to new purchases; an existing subscription keeps the
price it was bought at.

## 3. Check it in test mode

1. With the Stripe CLI: `stripe listen --forward-to localhost:3000/api/stripe/webhook` (use the
   printed `whsec_...` as `STRIPE_WEBHOOK_SECRET` locally).
2. Buy a subscription price from `/app/compra` with the test card `4242 4242 4242 4242`. The first
   `invoice.paid` creates the membership; it shows in **Cuenta** with its end date and the
   auto-renewal switch, and in **Mis programas**.
3. Turn auto-renewal off in **Cuenta**: Stripe marks the subscription to cancel at period end, and
   the membership keeps access until its end date.
4. A test clock (Stripe → **Billing** → **Test clocks**) advances time to see a renewal
   (`invoice.paid` extends the end date) or a failed payment (nothing is extended; access ends on
   the end date).

## Refunds (manual, for now)

There is no refund button yet. To refund a membership: refund the payment in Stripe (or the transfer
by bank), **cancel the Stripe subscription** for an auto-renewing one (otherwise its next paid
invoice activates the membership again), and ask a developer to mark the membership refunded and end
its enrollments.
