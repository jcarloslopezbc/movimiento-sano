// One line of "Mis pagos e inscripciones": what she bought, how she paid, and where it stands.

export type PaymentRecord = {
  id: string;
  provider: string;
  // Stripe session id, or the transfer reference (MS-XXXXXXXX).
  reference: string;
  amountMxn: number;
  status: string;
  createdAt: string;
  programTitle: string | null;
  offerTitle: string | null;
  enrollmentStatus: string | null;
};

export type BadgeTone = "success" | "warning" | "muted";
export type PaymentRow = {
  id: string;
  title: string;
  detail: string;
  reference: string | null;
  amount: string;
  badge: { label: string; tone: BadgeTone };
};

const ENROLLMENT_BADGES: Record<string, { label: string; tone: BadgeTone }> = {
  active: { label: "Activa", tone: "success" },
  paused: { label: "En pausa", tone: "warning" },
  expired: { label: "Vencida", tone: "muted" },
  refunded: { label: "Reembolsada", tone: "muted" },
  pending: { label: "Pendiente", tone: "warning" },
};

const PAYMENT_BADGES: Record<string, { label: string; tone: BadgeTone }> = {
  pending: { label: "Pendiente", tone: "warning" },
  failed: { label: "Rechazado", tone: "muted" },
  unfulfilled: { label: "Por reembolsar", tone: "warning" },
};

const DATE = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", year: "numeric", timeZone: "America/Mexico_City" });

function formatDate(iso: string): string {
  return DATE.format(new Date(iso)).replace(/\./g, "").replace(/ de /g, " ");
}

function formatAmount(amount: number): string {
  const digits = Number.isInteger(amount) ? 0 : 2;
  return new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(amount);
}

function badgeOf(record: PaymentRecord): PaymentRow["badge"] {
  if (record.status === "paid") {
    return (record.enrollmentStatus && ENROLLMENT_BADGES[record.enrollmentStatus]) || { label: "Pagado", tone: "muted" };
  }
  return PAYMENT_BADGES[record.status] ?? { label: "En revisión", tone: "muted" };
}

export function toPaymentRow(record: PaymentRecord): PaymentRow {
  const isTransfer = record.provider === "transfer";
  const title = [record.programTitle, record.offerTitle].filter(Boolean).join(" · ") || "Programa";
  return {
    id: record.id,
    title,
    detail: `${isTransfer ? "SPEI" : "Tarjeta"} · ${formatDate(record.createdAt)}`,
    reference: isTransfer ? `Ref. ${record.reference}` : null,
    amount: formatAmount(record.amountMxn),
    badge: badgeOf(record),
  };
}
