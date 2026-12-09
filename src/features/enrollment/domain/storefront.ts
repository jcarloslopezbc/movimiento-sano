// What the student screens show about offers, transfers and block status. Pure, no I/O.
// UI copy is neutral Spanish; identifiers stay in English.

import type { MembershipPlanOffer } from "./membership-offers";

export type StorefrontOffer = {
  id: string;
  title: string;
  priceMxn: number;
  // Periods of the program the offer sells; null = every block still to buy.
  periods: number | null;
  accessMonths: number;
};

export type OutlineBlock = { period: number; position: number; title: string; purchased: boolean; unlocked: boolean };

export type StorefrontProgram = {
  id: string;
  // A student sees a program's own row only once enrolled (RLS), so these can be unknown.
  title: string | null;
  monthsPerPeriod: number | null;
  // First block she can still buy; null when nothing is left.
  nextBlock: number | null;
  offers: StorefrontOffer[];
  // Blocks the program has (`program_block_count`), known before her first purchase too.
  blockCount: number;
  // Her blocks, only for programs she is enrolled in: empty before her first purchase.
  outline: OutlineBlock[];
};

export type Storefront = { transfersEnabled: boolean; programs: StorefrontProgram[]; plans: MembershipPlanOffer[] };

export type TransferAccount = { clabe: string; bank: string; recipient: string };

export type PaymentStatus = "pending" | "paid" | "failed" | "unfulfilled";

export type TransferPayment = { reference: string; amountMxn: number; status: PaymentStatus };

export type TransferRefusal = "unauthenticated" | "disabled" | "not_on_sale" | "nothing_to_buy";

export function formatPrice(priceMxn: number): string {
  return new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" }).format(priceMxn);
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

// `blockCount`: how many blocks the program has (its outline, which lists every block).
export type OfferContext = Pick<StorefrontProgram, "monthsPerPeriod" | "nextBlock" | "blockCount">;

export type OfferView = { price: string; includes: string | null; access: string };

// What an offer gives her: the block range counted from her next block (the same rule as
// `grant_payment`: periods x months per period blocks, never past the program's last block).
export function presentOffer(
  offer: StorefrontOffer,
  context: OfferContext,
): OfferView {
  return {
    price: formatPrice(offer.priceMxn),
    includes: includesLabel(offer, context),
    access: `Acceso por ${plural(offer.accessMonths, "mes", "meses")}`,
  };
}

function includesLabel(offer: StorefrontOffer, { monthsPerPeriod, nextBlock, blockCount }: OfferContext): string | null {
  if (nextBlock === null) return null;
  if (offer.periods !== null && monthsPerPeriod === null) return plural(offer.periods, "periodo", "periodos") + " del programa";
  const last = offer.periods === null ? blockCount : Math.min(nextBlock + offer.periods * monthsPerPeriod! - 1, blockCount);
  const count = last - nextBlock + 1;
  return count === 1 ? `1 bloque (el ${nextBlock})` : `${count} bloques (del ${nextBlock} al ${last})`;
}

export function blockStatusLabel(block: Pick<OutlineBlock, "purchased" | "unlocked">): string {
  if (!block.purchased) return "Sin comprar";
  return block.unlocked ? "Disponible" : "Comprado, se abre pronto";
}

const REFUSALS: Record<TransferRefusal | "unavailable", string> = {
  unauthenticated: "Inicia sesión para continuar con tu compra.",
  disabled: "El pago por transferencia no está disponible por ahora. Puedes pagar con tarjeta.",
  not_on_sale: "Esta oferta ya no está a la venta.",
  nothing_to_buy: "Ya compraste todos los bloques de este programa.",
  unavailable: "No pudimos registrar tu transferencia. Inténtalo de nuevo en unos minutos.",
};

export function transferRefusalMessage(reason: TransferRefusal | "unavailable"): string {
  return REFUSALS[reason];
}
