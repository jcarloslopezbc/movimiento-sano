import type { SupabaseClient } from "@supabase/supabase-js";

import { isMembershipPaymentType, isMembershipPeriod } from "@/features/membership/domain/membership";
import { accessToday } from "@/features/workout-session/domain/today";

import type { CheckoutOffer, MembershipCheckoutPrice } from "../domain/checkout";
import type { MembershipPlanOffer, MembershipPriceOffer } from "../domain/membership-offers";
import { CheckoutRejectedError, type EnrollmentRepository, TransferRefusedError } from "../application/ports";
import { type AccessMode, buildPreview, type PreviewRow, type OutlineBlock, type PaymentStatus, StorefrontOffer, StorefrontProgram, TransferPayment, TransferRefusal } from "../domain/storefront";

// `offer_price` is the price in force (SQL function of program_offers, a computed column): the one rule for it.
type OfferRow = { id: string; program_id: string; title: string; offer_price: number | string; access_months: number; is_active: boolean };

// Pass the request's server client for a student's checkout (RLS: she sees only active offers of
// published programs and `next_purchasable_block` answers about her), or the service client in the
// webhook (it sees every offer and may call `record_checkout`, which only the service role can).
export function createSupabaseEnrollmentRepository(supabase: SupabaseClient): EnrollmentRepository {
  async function nextPurchasableBlock(programId: string): Promise<number | null> {
    const { data, error } = await supabase.rpc("next_purchasable_block", { program: programId });
    if (error) throw new Error(`Could not read the next purchasable block: ${error.message}`, { cause: error });
    return (data as number | null) ?? null;
  }

  return {
    async getOffer(offerId): Promise<CheckoutOffer | null> {
      const { data, error } = await supabase
        .from("program_offers")
        .select("id, program_id, title, offer_price, access_months, is_active")
        .eq("id", offerId)
        .maybeSingle();
      if (error) throw new Error(`Could not read the offer: ${error.message}`, { cause: error });
      if (!data) return null;
      const row = data as OfferRow;
      return {
        id: row.id,
        programId: row.program_id,
        title: row.title,
        // numeric columns may arrive as strings depending on the PostgREST settings.
        priceMxn: Number(row.offer_price),
        accessMonths: row.access_months,
        isActive: row.is_active,
      };
    },

    nextPurchasableBlock,

    async recordCheckout({ sessionId, userId, offerId, amountMxn, paid }) {
      const { error } = await supabase.rpc("record_checkout", { session: sessionId, buyer: userId, offer: offerId, amount: amountMxn, paid });
      if (error && isPermanentRefusal(error.code)) throw new CheckoutRejectedError(`${error.code} ${error.message}`, { cause: error });
      if (error) throw new Error(`Could not record the checkout: ${error.message}`, { cause: error });
    },

    async recordGuestCheckout({ sessionId, email, offerId, amountMxn, paid }) {
      const { error } = await supabase.rpc("record_guest_checkout", {
        p_session: sessionId,
        p_email: email,
        p_offer: offerId,
        p_amount: amountMxn,
        p_paid: paid,
      });
      if (error && isPermanentRefusal(error.code)) throw new CheckoutRejectedError(`${error.code} ${error.message}`, { cause: error });
      if (error) throw new Error(`Could not record the guest checkout: ${error.message}`, { cause: error });
    },

    async getProgram(programId) {
      const { data, error } = await supabase.from("programs").select("title, access_from").eq("id", programId).maybeSingle();
      if (error) throw new Error(`Could not read the program: ${error.message}`, { cause: error });
      if (!data) return null;
      const row = data as { title: string; access_from: string | null };
      return { title: row.title, accessFrom: row.access_from };
    },

    async readStorefront(userId) {
      const today = accessToday();
      const [offersResult, programsResult, settings, onSale, plans, previewResult, waitingResult] = await Promise.all([
        supabase.from("program_offers").select("id, program_id, title, price_mxn, offer_price, promo_until, periods, access_months").eq("is_active", true).order("offer_price"),
        // Programs she is enrolled in (RLS), plus every published program on sale
        // (`storefront_programs`, readable before her first purchase).
        supabase.from("programs").select("id, title, months_per_period, description_md, weeks_per_block, access_from, access_mode").order("title"),
        supabase.from("payment_settings").select("transfer_enabled, clabe, bank, recipient").maybeSingle(),
        supabase.rpc("storefront_programs"),
        readMembershipPlans(supabase),
        // Names of blocks, weeks and days of the programs on sale (never exercises or videos).
        supabase.rpc("storefront_program_preview"),
        // Her active enrollments, filtered by her id: staff can read every student's rows. Only these
        // rows (never the `programs` read, which returns every program to staff) say which programs
        // are hers; purchases that start later (odd/tasks/e27-strength-launch.md S4) wait for their day.
        supabase.from("enrollments").select("program_id, starts_on, ends_on").eq("user_id", userId).eq("status", "active"),
      ]);
      if (offersResult.error) throw new Error(`Could not read the offers: ${offersResult.error.message}`, { cause: offersResult.error });
      if (programsResult.error) throw new Error(`Could not read the programs: ${programsResult.error.message}`, { cause: programsResult.error });
      if (settings.error) throw new Error(`Could not read the payment settings: ${settings.error.message}`, { cause: settings.error });
      if (onSale.error) throw new Error(`Could not read the programs on sale: ${onSale.error.message}`, { cause: onSale.error });
      if (previewResult.error) throw new Error(`Could not read the program previews: ${previewResult.error.message}`, { cause: previewResult.error });
      if (waitingResult.error) throw new Error(`Could not read her waiting purchases: ${waitingResult.error.message}`, { cause: waitingResult.error });
      // Programs in force today are hers (what `has_active_enrollment` answers under RLS); the
      // earliest start per program she still waits for goes in `waiting`.
      const enrolled = new Set<string>();
      const waiting = new Map<string, string>();
      for (const row of (waitingResult.data ?? []) as WaitingRow[]) {
        if (row.ends_on !== null && row.ends_on < today) continue;
        if (row.starts_on <= today) {
          enrolled.add(row.program_id);
          continue;
        }
        const current = waiting.get(row.program_id);
        if (current === undefined || row.starts_on < current) waiting.set(row.program_id, row.starts_on);
      }
      const previewRows = new Map<string, PreviewRow[]>();
      for (const row of (previewResult.data ?? []) as PreviewRow[]) previewRows.set(row.program_id, [...(previewRows.get(row.program_id) ?? []), row]);

      // The storefront row of a program on sale goes last: it is the one with the access fields, and
      // staff read every `programs` row through RLS.
      const known = new Map([...(programsResult.data as ProgramRow[]), ...(onSale.data as ProgramRow[])].map((p) => [p.id, p]));
      const offersByProgram = new Map<string, StorefrontOffer[]>();
      for (const row of offersResult.data as StorefrontOfferRow[]) {
        const offers = offersByProgram.get(row.program_id) ?? [];
        const price = Number(row.offer_price);
        const regular = Number(row.price_mxn);
        // The promo is below the regular price (a table constraint), so a lower price in force means it applies.
        const launch = row.promo_until && price < regular ? { launch: { regularPriceMxn: regular, until: row.promo_until } } : {};
        offers.push({ id: row.id, title: row.title, priceMxn: price, ...launch, periods: row.periods, accessMonths: row.access_months });
        offersByProgram.set(row.program_id, offers);
      }

      const programIds = [...new Set([...offersByProgram.keys(), ...known.keys()])];
      // One call each for every program (one call per program exhausts connections with hundreds on
      // sale); her outline only for the programs she is enrolled in, the only ones it lists blocks for.
      const [nextBlocks, blockCounts] = await Promise.all([readNextBlocks(supabase, programIds), readBlockCounts(supabase, programIds)]);
      const programs = await Promise.all(
        programIds.map(async (id): Promise<StorefrontProgram> => {
          const program = known.get(id);
          const nextBlock = nextBlocks.get(id) ?? null;
          const blockCount = blockCounts.get(id) ?? 0;
          const outline = enrolled.has(id) ? await readOutline(supabase, id) : [];
          return {
            id,
            title: program?.title ?? null,
            monthsPerPeriod: program?.months_per_period ?? null,
            weeksPerBlock: program?.weeks_per_block ?? null,
            nextBlock,
            offers: offersByProgram.get(id) ?? [],
            blockCount,
            outline,
            description: program?.description_md ?? null,
            // Only for programs she has not bought: a buyer keeps her own outline.
            // A buyer who waits for the start has bought it too.
            preview: enrolled.has(id) || waiting.has(id) ? [] : buildPreview(previewRows.get(id) ?? []),
            accessFrom: program?.access_from ?? null,
            accessMode: program?.access_mode ?? "months",
            waitingFrom: waiting.get(id) ?? null,
          };
        }),
      );
      return {
        transfersEnabled: toTransferAccount(settings.data as SettingsRow | null) !== null,
        programs,
        plans,
      };
    },

    async requestTransfer(offerId) {
      const { data, error } = await supabase.rpc("request_transfer", { offer: offerId });
      const reason = transferRefusalReason(error?.code);
      if (reason) throw new TransferRefusedError(reason);
      if (error) throw new Error(`Could not request the transfer: ${error.message}`, { cause: error });
      // Cosmetic (the email and page words): a failure here never fails the request.
      const startsOn = await purchaseStart(supabase, data as PaymentRow).catch(() => null);
      return toTransfer(data as PaymentRow, startsOn);
    },

    async getTransfer(userId, reference) {
      const { data, error } = await supabase
        .from("payments")
        .select("provider_session_id, amount_mxn, status, program_id, enrollment_id")
        .eq("provider", "transfer")
        .eq("provider_session_id", reference)
        .eq("user_id", userId)
        .maybeSingle();
      if (error) throw new Error(`Could not read the transfer: ${error.message}`, { cause: error });
      if (data) return toTransfer(data as PaymentRow, await purchaseStart(supabase, data as PaymentRow));

      // Not a program payment: it may be her membership transfer (references never collide).
      const membership = await supabase
        .from("membership_payments")
        .select("provider_ref, amount_mxn, status")
        .eq("provider", "transfer")
        .eq("provider_ref", reference)
        .eq("user_id", userId)
        .maybeSingle();
      if (membership.error) throw new Error(`Could not read the membership transfer: ${membership.error.message}`, { cause: membership.error });
      return membership.data ? toMembershipTransfer(membership.data as MembershipPaymentRow) : null;
    },

    async getTransferAccount() {
      const { data, error } = await supabase.from("payment_settings").select("transfer_enabled, clabe, bank, recipient").maybeSingle();
      if (error) throw new Error(`Could not read the payment settings: ${error.message}`, { cause: error });
      return toTransferAccount(data as SettingsRow | null);
    },

    async getCardPayment(userId, sessionId) {
      const { data, error } = await supabase
        .from("payments")
        .select("status, program_id, enrollment_id")
        .eq("provider", "stripe")
        .eq("provider_session_id", sessionId)
        .eq("user_id", userId)
        .maybeSingle();
      if (error) throw new Error(`Could not read the payment: ${error.message}`, { cause: error });
      if (data) {
        const startsOn = await purchaseStart(supabase, data as unknown as PaymentRow);
        return { status: (data as { status: PaymentStatus }).status, kind: "program", ...(startsOn ? { startsOn } : {}) };
      }

      const membership = await supabase
        .from("membership_payments")
        .select("status")
        .eq("provider", "stripe")
        .eq("provider_ref", sessionId)
        .eq("user_id", userId)
        .maybeSingle();
      if (membership.error) throw new Error(`Could not read the membership payment: ${membership.error.message}`, { cause: membership.error });
      return membership.data ? { status: (membership.data as { status: PaymentStatus }).status, kind: "membership" } : null;
    },

    async getMembershipPrice(priceId): Promise<MembershipCheckoutPrice | null> {
      const { data, error } = await supabase
        .from("membership_prices")
        .select("id, plan_id, period, payment_type, price_mxn, is_active, membership_plans!inner(title, is_active)")
        .eq("id", priceId)
        .maybeSingle();
      if (error) throw new Error(`Could not read the membership price: ${error.message}`, { cause: error });
      if (!data) return null;
      const row = data as unknown as MembershipPriceRow;
      // The enums come from the database; an unknown value means the app is behind a migration.
      if (!isMembershipPeriod(row.period) || !isMembershipPaymentType(row.payment_type)) {
        throw new Error(`Membership price ${row.id} has an unknown period or payment type`);
      }
      return {
        id: row.id,
        planId: row.plan_id,
        planTitle: row.membership_plans.title,
        period: row.period,
        paymentType: row.payment_type,
        priceMxn: Number(row.price_mxn),
        isActive: row.is_active && row.membership_plans.is_active,
      };
    },

    async recordMembershipCheckout({ sessionId, userId, priceId, amountMxn, paid }) {
      const { error } = await supabase.rpc("record_membership_checkout", { session: sessionId, buyer: userId, price: priceId, amount: amountMxn, paid });
      if (error && isPermanentRefusal(error.code)) throw new CheckoutRejectedError(`${error.code} ${error.message}`, { cause: error });
      if (error) throw new Error(`Could not record the membership checkout: ${error.message}`, { cause: error });
    },

    async requestMembershipTransfer(priceId) {
      const { data, error } = await supabase.rpc("request_membership_transfer", { price: priceId });
      const reason = transferRefusalReason(error?.code);
      if (reason) throw new TransferRefusedError(reason);
      if (error) throw new Error(`Could not request the membership transfer: ${error.message}`, { cause: error });
      return toMembershipTransfer(data as MembershipPaymentRow);
    },

    async recordSubscriptionInvoice({ invoiceId, subscriptionId, customerId, userId, priceId, amountMxn, periodEnd }) {
      const { error } = await supabase.rpc("record_subscription_invoice", {
        invoice: invoiceId,
        subscription: subscriptionId,
        customer: customerId,
        buyer: userId,
        price: priceId,
        amount: amountMxn,
        period_end: periodEnd,
      });
      if (error && isPermanentRefusal(error.code)) throw new CheckoutRejectedError(`${error.code} ${error.message}`, { cause: error });
      if (error) throw new Error(`Could not record the subscription invoice: ${error.message}`, { cause: error });
    },

    async setSubscriptionAutoRenew(subscriptionId, autoRenew) {
      const { error } = await supabase.rpc("set_subscription_auto_renew", { subscription: subscriptionId, renew: autoRenew });
      if (error) throw new Error(`Could not set the subscription auto-renew: ${error.message}`, { cause: error });
    },

    async getMembershipBySubscription(subscriptionId) {
      const { data, error } = await supabase
        .from("memberships")
        .select("user_id, membership_plans(title)")
        .eq("stripe_subscription_id", subscriptionId)
        .maybeSingle();
      if (error) throw new Error(`Could not read the membership of the subscription: ${error.message}`, { cause: error });
      if (!data) return null;
      const row = data as unknown as { user_id: string; membership_plans: { title: string } | null };
      return { userId: row.user_id, planTitle: row.membership_plans?.title ?? null };
    },
  };
}

// Data errors (class 22), constraint violations (class 23) and an unknown offer (P0002) fail the
// same way on every retry. A unique violation (23505) is the exception: two deliveries of the same
// session racing; the retry finds the recorded payment.
export function isPermanentRefusal(code: string | undefined): boolean {
  if (code === undefined || code === "23505") return false;
  return code.startsWith("22") || code.startsWith("23") || code === "P0002";
}

type ProgramRow = { id: string; title: string; months_per_period: number; description_md?: string | null; weeks_per_block?: number | null; access_from?: string | null; access_mode?: AccessMode };
type WaitingRow = { program_id: string; starts_on: string; ends_on: string | null };
type StorefrontOfferRow = {
  id: string;
  program_id: string;
  title: string;
  price_mxn: number | string;
  offer_price: number | string;
  promo_until: string | null;
  periods: number | null;
  access_months: number;
};
type PaymentRow = { provider_session_id: string; amount_mxn: number | string; status: PaymentStatus; program_id?: string; enrollment_id?: string | null };
type MembershipPaymentRow = { provider_ref: string; amount_mxn: number | string; status: PaymentStatus };
type MembershipPriceRow = {
  id: string;
  plan_id: string;
  period: string;
  payment_type: string;
  price_mxn: number | string;
  is_active: boolean;
  membership_plans: { title: string; is_active: boolean };
};
type SettingsRow = { transfer_enabled: boolean; clabe: string | null; bank: string | null; recipient: string | null };

function toTransfer(row: PaymentRow, startsOn: string | null = null): TransferPayment {
  return { reference: row.provider_session_id, amountMxn: Number(row.amount_mxn), status: row.status, ...(startsOn ? { startsOn } : {}) };
}

// The day a program purchase starts, when it is still ahead (odd/tasks/e27-strength-launch.md S4): the
// start of the enrollment it granted, else (still pending) the program's access date. Null otherwise.
async function purchaseStart(supabase: SupabaseClient, row: PaymentRow): Promise<string | null> {
  if (!row.program_id) return null;
  const today = accessToday();
  if (row.enrollment_id) {
    const { data, error } = await supabase.from("enrollments").select("starts_on").eq("id", row.enrollment_id).maybeSingle();
    if (error) throw new Error(`Could not read the purchase start: ${error.message}`, { cause: error });
    const startsOn = (data as { starts_on: string } | null)?.starts_on ?? null;
    return startsOn && startsOn > today ? startsOn : null;
  }
  const { data, error } = await supabase.rpc("storefront_programs");
  if (error) throw new Error(`Could not read the programs on sale: ${error.message}`, { cause: error });
  const accessFrom = ((data ?? []) as { id: string; access_from: string | null }[]).find((program) => program.id === row.program_id)?.access_from ?? null;
  return accessFrom && accessFrom > today ? accessFrom : null;
}

function toMembershipTransfer(row: MembershipPaymentRow): TransferPayment {
  return { reference: row.provider_ref, amountMxn: Number(row.amount_mxn), status: row.status };
}

// Plans on sale with their prices on sale, and the ids of the programs they include (student
// client: RLS shows only plans on sale; the filters keep a staff member's view the same).
async function readMembershipPlans(supabase: SupabaseClient): Promise<MembershipPlanOffer[]> {
  const [plans, links, prices] = await Promise.all([
    supabase.from("membership_plans").select("id, title, description").eq("is_active", true).order("position").order("title"),
    // Titles of the published programs of plans on sale: she cannot read those programs herself.
    supabase.rpc("membership_plan_programs_on_sale"),
    supabase.from("membership_prices").select("id, plan_id, period, payment_type, price_mxn").eq("is_active", true).order("price_mxn"),
  ]);
  if (plans.error) throw new Error(`Could not read the membership plans: ${plans.error.message}`, { cause: plans.error });
  if (links.error) throw new Error(`Could not read the plan programs: ${links.error.message}`, { cause: links.error });
  if (prices.error) throw new Error(`Could not read the membership prices: ${prices.error.message}`, { cause: prices.error });

  const pricesByPlan = new Map<string, MembershipPriceOffer[]>();
  for (const row of prices.data as { id: string; plan_id: string; period: string; payment_type: string; price_mxn: number | string }[]) {
    if (!isMembershipPeriod(row.period) || !isMembershipPaymentType(row.payment_type)) continue;
    const list = pricesByPlan.get(row.plan_id) ?? [];
    list.push({ id: row.id, period: row.period, paymentType: row.payment_type, priceMxn: Number(row.price_mxn) });
    pricesByPlan.set(row.plan_id, list);
  }
  return (plans.data as { id: string; title: string; description: string | null }[]).map((plan) => ({
    id: plan.id,
    title: plan.title,
    description: plan.description,
    programTitles: (links.data as { plan_id: string; title: string }[]).filter((l) => l.plan_id === plan.id).map((l) => l.title),
    prices: pricesByPlan.get(plan.id) ?? [],
  }));
}

// Details count only when the administrator enabled transfers (the database already requires all
// three fields then); a student can read the settings row either way.
function toTransferAccount(row: SettingsRow | null) {
  if (!row?.transfer_enabled || !row.clabe || !row.bank || !row.recipient) return null;
  return { clabe: row.clabe, bank: row.bank, recipient: row.recipient };
}

// Not from the outline: `program_outline` lists blocks only once she is enrolled.
async function readBlockCounts(supabase: SupabaseClient, programIds: string[]): Promise<Map<string, number>> {
  if (programIds.length === 0) return new Map();
  const { data, error } = await supabase.rpc("program_block_counts", { programs: programIds });
  if (error) throw new Error(`Could not count the blocks of the programs: ${error.message}`, { cause: error });
  return new Map((data as { program_id: string; block_count: number }[]).map((row) => [row.program_id, row.block_count]));
}

// The first block she can still buy of each program; null when nothing is left.
async function readNextBlocks(supabase: SupabaseClient, programIds: string[]): Promise<Map<string, number | null>> {
  if (programIds.length === 0) return new Map();
  const { data, error } = await supabase.rpc("next_purchasable_blocks", { programs: programIds });
  if (error) throw new Error(`Could not read the next blocks to buy: ${error.message}`, { cause: error });
  return new Map((data as { program_id: string; next_block: number | null }[]).map((row) => [row.program_id, row.next_block]));
}

async function readOutline(supabase: SupabaseClient, programId: string): Promise<OutlineBlock[]> {
  const { data, error } = await supabase.rpc("program_outline", { program: programId });
  if (error) throw new Error(`Could not read the program outline: ${error.message}`, { cause: error });
  return (data as { period: number; block_position: number; block_title: string; purchased: boolean; unlocked: boolean }[]).map((b) => ({
    period: b.period,
    position: b.block_position,
    title: b.block_title,
    purchased: b.purchased,
    unlocked: b.unlocked,
  }));
}

// `request_transfer` errors: 55000 transfers disabled, P0002 offer not on sale, 23514 nothing
// left to buy, 42501 not signed in. Anything else is a storage failure (null).
export function transferRefusalReason(code: string | undefined): TransferRefusal | null {
  switch (code) {
    case "55000":
      return "disabled";
    case "P0002":
      return "not_on_sale";
    case "23514":
      return "nothing_to_buy";
    case "42501":
      return "unauthenticated";
    default:
      return null;
  }
}
