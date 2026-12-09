import type { SupabaseClient } from "@supabase/supabase-js";

import type { CheckoutOffer } from "../domain/checkout";
import { CheckoutRejectedError, type EnrollmentRepository, TransferRefusedError } from "../application/ports";
import type { OutlineBlock, PaymentStatus, StorefrontOffer, StorefrontProgram, TransferPayment, TransferRefusal } from "../domain/storefront";

type OfferRow = { id: string; program_id: string; title: string; price_mxn: number | string; access_months: number; is_active: boolean };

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
        .select("id, program_id, title, price_mxn, access_months, is_active")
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
        priceMxn: Number(row.price_mxn),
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

    async readStorefront() {
      const [offersResult, programsResult, settings, onSale] = await Promise.all([
        supabase.from("program_offers").select("id, program_id, title, price_mxn, periods, access_months").eq("is_active", true).order("price_mxn"),
        // Programs she is enrolled in (RLS), plus every published program on sale
        // (`storefront_programs`, readable before her first purchase).
        supabase.from("programs").select("id, title, months_per_period").order("title"),
        supabase.from("payment_settings").select("transfer_enabled, clabe, bank, recipient").maybeSingle(),
        supabase.rpc("storefront_programs"),
      ]);
      if (offersResult.error) throw new Error(`Could not read the offers: ${offersResult.error.message}`, { cause: offersResult.error });
      if (programsResult.error) throw new Error(`Could not read the programs: ${programsResult.error.message}`, { cause: programsResult.error });
      if (settings.error) throw new Error(`Could not read the payment settings: ${settings.error.message}`, { cause: settings.error });
      if (onSale.error) throw new Error(`Could not read the programs on sale: ${onSale.error.message}`, { cause: onSale.error });

      const known = new Map([...(onSale.data as ProgramRow[]), ...(programsResult.data as ProgramRow[])].map((p) => [p.id, p]));
      const offersByProgram = new Map<string, StorefrontOffer[]>();
      for (const row of offersResult.data as StorefrontOfferRow[]) {
        const offers = offersByProgram.get(row.program_id) ?? [];
        offers.push({ id: row.id, title: row.title, priceMxn: Number(row.price_mxn), periods: row.periods, accessMonths: row.access_months });
        offersByProgram.set(row.program_id, offers);
      }

      const programIds = [...new Set([...offersByProgram.keys(), ...known.keys()])];
      const programs = await Promise.all(
        programIds.map(async (id): Promise<StorefrontProgram> => {
          const program = known.get(id);
          const [nextBlock, blockCount, outline] = await Promise.all([
            nextPurchasableBlock(id),
            readBlockCount(supabase, id),
            program ? readOutline(supabase, id) : Promise.resolve([]),
          ]);
          return {
            id,
            title: program?.title ?? null,
            monthsPerPeriod: program?.months_per_period ?? null,
            nextBlock,
            offers: offersByProgram.get(id) ?? [],
            blockCount,
            outline,
          };
        }),
      );
      return { transfersEnabled: toTransferAccount(settings.data as SettingsRow | null) !== null, programs };
    },

    async requestTransfer(offerId) {
      const { data, error } = await supabase.rpc("request_transfer", { offer: offerId });
      const reason = transferRefusalReason(error?.code);
      if (reason) throw new TransferRefusedError(reason);
      if (error) throw new Error(`Could not request the transfer: ${error.message}`, { cause: error });
      return toTransfer(data as PaymentRow);
    },

    async getTransfer(userId, reference) {
      const { data, error } = await supabase
        .from("payments")
        .select("provider_session_id, amount_mxn, status")
        .eq("provider", "transfer")
        .eq("provider_session_id", reference)
        .eq("user_id", userId)
        .maybeSingle();
      if (error) throw new Error(`Could not read the transfer: ${error.message}`, { cause: error });
      return data ? toTransfer(data as PaymentRow) : null;
    },

    async getTransferAccount() {
      const { data, error } = await supabase.from("payment_settings").select("transfer_enabled, clabe, bank, recipient").maybeSingle();
      if (error) throw new Error(`Could not read the payment settings: ${error.message}`, { cause: error });
      return toTransferAccount(data as SettingsRow | null);
    },

    async getCardPayment(userId, sessionId) {
      const { data, error } = await supabase
        .from("payments")
        .select("status")
        .eq("provider", "stripe")
        .eq("provider_session_id", sessionId)
        .eq("user_id", userId)
        .maybeSingle();
      if (error) throw new Error(`Could not read the payment: ${error.message}`, { cause: error });
      return data ? { status: (data as { status: PaymentStatus }).status } : null;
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

type ProgramRow = { id: string; title: string; months_per_period: number };
type StorefrontOfferRow = { id: string; program_id: string; title: string; price_mxn: number | string; periods: number | null; access_months: number };
type PaymentRow = { provider_session_id: string; amount_mxn: number | string; status: PaymentStatus };
type SettingsRow = { transfer_enabled: boolean; clabe: string | null; bank: string | null; recipient: string | null };

function toTransfer(row: PaymentRow): TransferPayment {
  return { reference: row.provider_session_id, amountMxn: Number(row.amount_mxn), status: row.status };
}

// Details count only when the administrator enabled transfers (the database already requires all
// three fields then); a student can read the settings row either way.
function toTransferAccount(row: SettingsRow | null) {
  if (!row?.transfer_enabled || !row.clabe || !row.bank || !row.recipient) return null;
  return { clabe: row.clabe, bank: row.bank, recipient: row.recipient };
}

// Not from the outline: `program_outline` lists blocks only once she is enrolled.
async function readBlockCount(supabase: SupabaseClient, programId: string): Promise<number> {
  const { data, error } = await supabase.rpc("program_block_count", { program: programId });
  if (error) throw new Error(`Could not count the blocks of a program: ${error.message}`, { cause: error });
  return data as number;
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
