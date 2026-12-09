// Membership vocabulary shared by the admin, the storefront and checkout (odd/tasks/e18-membership.md
// S2). The values mirror the database enums `membership_period` and `membership_payment_type`, and
// the month counts mirror `membership_period_months()`.

export const MEMBERSHIP_PERIODS = ["monthly", "bimonthly", "annual"] as const;
export type MembershipPeriod = (typeof MEMBERSHIP_PERIODS)[number];

export const MEMBERSHIP_PAYMENT_TYPES = ["card", "transfer", "card_recurring"] as const;
export type MembershipPaymentType = (typeof MEMBERSHIP_PAYMENT_TYPES)[number];

const PERIODS: Record<MembershipPeriod, { months: number; label: string }> = {
  monthly: { months: 1, label: "Mensual" },
  bimonthly: { months: 2, label: "Bimestral" },
  annual: { months: 12, label: "Anual" },
};

const PAYMENT_TYPE_LABELS: Record<MembershipPaymentType, string> = {
  card: "Tarjeta (pago único)",
  transfer: "Transferencia",
  card_recurring: "Tarjeta con renovación automática",
};

// How often an auto-renewing subscription charges, as the storefront says it.
const RENEWAL_LABELS: Record<MembershipPeriod, string> = {
  monthly: "Se renueva cada mes",
  bimonthly: "Se renueva cada 2 meses",
  annual: "Se renueva cada año",
};

export function periodMonths(period: MembershipPeriod): number {
  return PERIODS[period].months;
}

export function periodLabel(period: MembershipPeriod): string {
  return PERIODS[period].label;
}

export function paymentTypeLabel(type: MembershipPaymentType): string {
  return PAYMENT_TYPE_LABELS[type];
}

export function renewalLabel(period: MembershipPeriod): string {
  return RENEWAL_LABELS[period];
}

export function isMembershipPeriod(value: unknown): value is MembershipPeriod {
  return typeof value === "string" && (MEMBERSHIP_PERIODS as readonly string[]).includes(value);
}

export function isMembershipPaymentType(value: unknown): value is MembershipPaymentType {
  return typeof value === "string" && (MEMBERSHIP_PAYMENT_TYPES as readonly string[]).includes(value);
}
