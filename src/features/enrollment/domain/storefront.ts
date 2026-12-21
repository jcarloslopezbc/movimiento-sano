// What the student screens show about offers, transfers and block status. Pure, no I/O.
// UI copy is neutral Spanish; identifiers stay in English.

import { formatLongDate } from "@/shared/domain/long-date";

import type { MembershipPlanOffer } from "./membership-offers";

// How a program's access works (mirrors `programs.access_mode`).
export type AccessMode = "months" | "progress";

export type StorefrontOffer = {
  id: string;
  title: string;
  // The price in force today (`offer_price` in the database decides it: nothing here compares dates).
  priceMxn: number;
  // Only while a launch price is in force (odd/tasks/e27-strength-launch.md S5): the regular price it
  // replaces and the last day (YYYY-MM-DD) it is valid.
  launch?: { regularPriceMxn: number; until: string };
  // Periods of the program the offer sells; null = every block still to buy.
  periods: number | null;
  accessMonths: number;
};

export type OutlineBlock = { period: number; position: number; title: string; purchased: boolean; unlocked: boolean };

// The locked breakdown of a program she has not bought (odd/tasks/e27-strength-launch.md S3):
// names only, never exercises, sets, videos or guidelines.
export type PreviewDay = { index: number; title: string };
// `published` false: the week is not published yet, the storefront says "Próximamente" instead of its days
// (odd/tasks/e27-strength-launch.md S6).
export type PreviewWeek = { position: number; published: boolean; days: PreviewDay[] };
export type PreviewBlock = { position: number; title: string; goal: string | null; weeks: PreviewWeek[] };

// One row of `storefront_program_preview()`: a block, and one of its days when it has any.
export type PreviewRow = {
  program_id: string;
  block_position: number;
  block_title: string;
  block_goal_md: string | null;
  weeks_per_block: number;
  week_position: number | null;
  day_index: number | null;
  day_title: string | null;
  week_published: boolean;
};

// Rows (already ordered) to blocks, each with every week 1..weeks_per_block, empty ones included.
export function buildPreview(rows: readonly PreviewRow[]): PreviewBlock[] {
  const blocks = new Map<number, PreviewBlock>();
  for (const row of rows) {
    let block = blocks.get(row.block_position);
    if (!block) {
      block = {
        position: row.block_position,
        title: row.block_title,
        goal: row.block_goal_md,
        weeks: Array.from({ length: row.weeks_per_block }, (_, index) => ({ position: index + 1, published: true, days: [] })),
      };
      blocks.set(row.block_position, block);
    }
    if (row.week_position !== null && !row.week_published) {
      const closed = block.weeks.find((week) => week.position === row.week_position);
      if (closed) closed.published = false;
      continue;
    }
    if (row.week_position === null || row.day_index === null || row.day_title === null) continue;
    block.weeks.find((week) => week.position === row.week_position)?.days.push({ index: row.day_index, title: row.day_title });
  }
  return [...blocks.values()].sort((a, b) => a.position - b.position);
}

export function dayLabel(day: PreviewDay): string {
  return `Día ${day.index} · ${day.title}`;
}

// `Semana 2 · Próximamente` while the week is unpublished (odd/tasks/e27-strength-launch.md S6).
export function weekLabel(week: PreviewWeek): string {
  return week.published ? `Semana ${week.position}` : `Semana ${week.position} · Próximamente`;
}

// `Bloque 1: Fuerza 01 · 8 semanas`.
export function blockLabel(block: PreviewBlock): string {
  return `Bloque ${block.position}: ${block.title} · ${plural(block.weeks.length, "semana", "semanas")}`;
}

// Headline of the locked breakdown before she buys (odd/tasks/e27-strength-launch.md S3): how many
// blocks, how long each one lasts, and how many days a week has. Days are left out while no week
// has days yet.
export function previewSummary(blocks: readonly PreviewBlock[]): string | null {
  if (blocks.length === 0) return null;
  const weeksPerBlock = blocks[0]!.weeks.length;
  const daysPerWeek = Math.max(0, ...blocks.flatMap((block) => block.weeks.map((week) => week.days.length)));
  const parts = [plural(blocks.length, "bloque", "bloques")];
  if (weeksPerBlock > 0) parts.push(`${plural(weeksPerBlock, "semana", "semanas")} por bloque`);
  if (daysPerWeek > 0) parts.push(`${plural(daysPerWeek, "día", "días")} por semana`);
  return parts.join(" · ");
}

export type StorefrontProgram = {
  id: string;
  // A student sees a program's own row only once enrolled (RLS), so these can be unknown.
  title: string | null;
  monthsPerPeriod: number | null;
  // Weeks each block lasts (programs.weeks_per_block); null when the program's row is unknown.
  weeksPerBlock: number | null;
  // First block she can still buy; null when nothing is left.
  nextBlock: number | null;
  offers: StorefrontOffer[];
  // Blocks the program has (`program_block_count`), known before her first purchase too.
  blockCount: number;
  // Her blocks, only for programs she is enrolled in: empty before her first purchase.
  outline: OutlineBlock[];
  // Public description (odd/tasks/e27-strength-launch.md S2), known before her first purchase too.
  description: string | null;
  // Locked breakdown, only for programs she has not bought (no enrollment): empty otherwise.
  preview: PreviewBlock[];
  // Pre-sale (odd/tasks/e27-strength-launch.md S4): the day purchases of the program start on (YYYY-MM-DD),
  // known before her first purchase; null without one.
  accessFrom: string | null;
  // How the access works (odd/tasks/e27-strength-launch.md S7): by months of the offer, or by progress.
  accessMode: AccessMode;
  // The day her own purchase starts, only while it is still ahead (RLS keeps a waiting enrollment closed).
  waitingFrom: string | null;
};

export type Storefront = { transfersEnabled: boolean; programs: StorefrontProgram[]; plans: MembershipPlanOffer[] };

export type TransferAccount = { clabe: string; bank: string; recipient: string };

export type PaymentStatus = "pending" | "paid" | "failed" | "unfulfilled";

// `startsOn`: the day her purchase starts when that is still ahead (a pre-sale, odd/tasks/e27-strength-launch.md S4).
export type TransferPayment = { reference: string; amountMxn: number; status: PaymentStatus; startsOn?: string };

// "Tu programa empieza el viernes 15 de enero de 2027."
export function startsOnNote(startsOn: string): string {
  return `Tu programa empieza el ${formatLongDate(startsOn)}.`;
}

// Before staff confirm a pre-sale transfer: `grant_payment` starts on the later of the access date and
// the confirmation day, so a transfer confirmed after the access date opens that day.
export function pendingTransferStartNote(startsOn: string): string {
  return `Tu programa empieza el ${formatLongDate(startsOn)}, o el día que confirmemos tu transferencia si es después.`;
}

export type TransferRefusal = "unauthenticated" | "disabled" | "not_on_sale" | "nothing_to_buy";

export function formatPrice(priceMxn: number): string {
  return new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" }).format(priceMxn);
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

// `blockCount`: how many blocks the program has (its outline, which lists every block).
// `accessMode` (odd/tasks/e27-strength-launch.md S7) changes how the access is described; omitted = months.
export type OfferContext = Pick<StorefrontProgram, "monthsPerPeriod" | "nextBlock" | "blockCount"> & { accessMode?: AccessMode; weeksPerBlock?: number | null };

export type OfferView = { price: string; includes: string | null; access: string; regularPrice?: string; launchNote?: string };

const PROGRESS_ACCESS = "Acceso por avance: entrena a tu ritmo; al terminar conservas tus rutinas para consultarlas.";

// What an offer gives her: the block range counted from her next block (the same rule as
// `grant_payment`: periods x months per period blocks, never past the program's last block).
export function presentOffer(
  offer: StorefrontOffer,
  context: OfferContext,
): OfferView {
  return {
    price: formatPrice(offer.priceMxn),
    includes: includesLabel(offer, context),
    access: context.accessMode === "progress" ? PROGRESS_ACCESS : `Acceso por ${plural(offer.accessMonths, "mes", "meses")}`,
    ...(offer.launch
      ? { regularPrice: formatPrice(offer.launch.regularPriceMxn), launchNote: `Precio de lanzamiento hasta el ${formatLongDate(offer.launch.until)}` }
      : {}),
  };
}

function includesLabel(offer: StorefrontOffer, { monthsPerPeriod, nextBlock, blockCount, weeksPerBlock }: OfferContext): string | null {
  if (nextBlock === null) return null;
  if (offer.periods !== null && monthsPerPeriod === null) return plural(offer.periods, "periodo", "periodos") + " del programa";
  const last = offer.periods === null ? blockCount : Math.min(nextBlock + offer.periods * monthsPerPeriod! - 1, blockCount);
  const count = last - nextBlock + 1;
  const label = count === 1 ? `1 bloque (el ${nextBlock})` : `${count} bloques (del ${nextBlock} al ${last})`;
  // odd/tasks/e27-strength-launch.md S5: how many weeks a block includes and how many in total.
  if (weeksPerBlock == null || weeksPerBlock <= 0) return label;
  return `${label} de ${plural(weeksPerBlock, "semana", "semanas")} · ${plural(count * weeksPerBlock, "semana", "semanas")} en total`;
}

// What the program card says about when access starts: her own purchase's start when she waits for it,
// else the program's access date for everyone; null when nothing is ahead. `today`: Mexico City day.
export function accessNotice(program: Pick<StorefrontProgram, "accessFrom" | "waitingFrom">, today: string): string | null {
  if (program.waitingFrom && program.waitingFrom > today) return `Tu compra empieza el ${formatLongDate(program.waitingFrom)}`;
  if (program.accessFrom && program.accessFrom > today) return `Acceso a partir del ${formatLongDate(program.accessFrom)}`;
  return null;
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
