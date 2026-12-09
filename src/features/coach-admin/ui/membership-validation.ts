import {
  MEMBERSHIP_PAYMENT_TYPES,
  MEMBERSHIP_PERIODS,
  type MembershipPaymentType,
  type MembershipPeriod,
} from "@/features/membership/domain/membership";

import type { FormState } from "./form-state";

// Pure rules of the membership admin (odd/tasks/e18-membership.md S1, S2): the plan form, the price
// grid and the program picker. The database enforces the same limits (title 1-120, description
// 2000, price 10.00 to 99999.99); this gives the coach a message per field first.

const MAX_TITLE = 120;
const MAX_DESCRIPTION = 2000;
const MIN_PRICE_MXN = 10;
const MAX_PRICE_MXN = 99_999.99;
// Same shape as isUuid in staff-content.ts, which is server-only and cannot load in a pure module.
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PRICE_PATTERN = /^\d+(\.\d{1,2})?$/;

export type PlanInput = { title: string; description: string; isActive: string };
export type PlanValues = { title: string; description: string | null; isActive: boolean };
export type PlanResult = { ok: true; value: PlanValues } | { ok: false; errors: Record<string, string> };

export function parsePlanInput(input: PlanInput): PlanResult {
  const title = input.title.trim();
  const description = input.description.trim();
  const errors: Record<string, string> = {};
  if (title === "") errors.title = "Escribe el nombre del plan.";
  else if (title.length > MAX_TITLE) errors.title = `Usa máximo ${MAX_TITLE} caracteres.`;
  if (description.length > MAX_DESCRIPTION) errors.description = `Usa máximo ${MAX_DESCRIPTION} caracteres.`;
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { title, description: description || null, isActive: input.isActive === "on" } };
}

// Form field names of one cell of the price grid.
export function priceFieldName(period: MembershipPeriod, type: MembershipPaymentType): string {
  return `price_${period}_${type}`;
}

export function activeFieldName(period: MembershipPeriod, type: MembershipPaymentType): string {
  return `active_${period}_${type}`;
}

export type PriceCell = { period: MembershipPeriod; paymentType: MembershipPaymentType };
export type PriceToSave = PriceCell & { priceMxn: number; isActive: boolean };
export type PriceGridResult =
  | { ok: true; value: { prices: PriceToSave[]; cleared: PriceCell[] } }
  | { ok: false; errors: Record<string, string> };

// Every cell is either a price to save (with its on/off) or an empty cell to clear: empty = no price.
export function parsePriceGrid(values: Record<string, string>): PriceGridResult {
  const prices: PriceToSave[] = [];
  const cleared: PriceCell[] = [];
  const errors: Record<string, string> = {};
  for (const period of MEMBERSHIP_PERIODS) {
    for (const paymentType of MEMBERSHIP_PAYMENT_TYPES) {
      const name = priceFieldName(period, paymentType);
      const raw = (values[name] ?? "").trim();
      if (raw === "") {
        cleared.push({ period, paymentType });
        continue;
      }
      if (!PRICE_PATTERN.test(raw)) {
        errors[name] = "Usa un precio en pesos con máximo dos decimales (por ejemplo 990 o 990.50).";
        continue;
      }
      const priceMxn = Number(raw);
      if (priceMxn < MIN_PRICE_MXN) errors[name] = "El precio mínimo es de $10 MXN.";
      else if (priceMxn > MAX_PRICE_MXN) errors[name] = "El precio máximo es de $99,999.99 MXN.";
      else prices.push({ period, paymentType, priceMxn, isActive: values[activeFieldName(period, paymentType)] === "on" });
    }
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { prices, cleared } };
}

// The programs ticked in the picker: each once, and only what can be an id.
export function parseProgramSelection(ids: readonly string[]): string[] {
  return [...new Set(ids.filter((id) => UUID_PATTERN.test(id)))];
}

// 23503 = foreign key violation: memberships and payments keep their plan (on delete restrict).
export function deletePlanMessage(errorCode: string | undefined): string {
  if (errorCode === "23503") return "No se puede borrar: hay membresías de este plan. Mejor quítalo de la venta.";
  return "No pudimos borrar. Intenta de nuevo en un momento.";
}

// `confirm_membership_transfer` and `reject_membership_transfer` return the payment: one that is not
// pending comes back unchanged, so the returned status says what really happened.
export function membershipTransferResultMessage(action: "confirm" | "reject", payment: { status: string } | null, errorCode?: string): FormState {
  if (!payment) {
    if (errorCode === "42501") return { status: "error", message: "Solo el equipo puede revisar transferencias." };
    if (errorCode === "P0002") return { status: "error", message: "Ya no existe ese pago de transferencia. Recarga la página." };
    return { status: "error", message: "No pudimos guardar. Intenta de nuevo en un momento." };
  }
  if (action === "confirm") {
    if (payment.status === "paid") return { status: "saved", message: "Transferencia confirmada: ya tiene su membresía." };
    if (payment.status === "failed") return { status: "error", message: "Esa transferencia ya estaba rechazada." };
  } else {
    if (payment.status === "failed") return { status: "saved", message: "Transferencia rechazada." };
    if (payment.status === "paid") return { status: "error", message: "Esa transferencia ya estaba confirmada: no se puede rechazar." };
  }
  return { status: "error", message: "Esa transferencia sigue pendiente. Recarga la página e intenta de nuevo." };
}
