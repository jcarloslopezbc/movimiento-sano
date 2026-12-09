// One line of "Mi membresía" in her account: the plan, how she pays, until when she has access and,
// for an active subscription, the auto-renew switch (odd/tasks/e18-membership.md S4, S8). Pure, no I/O.

import { type MembershipPaymentType, type MembershipPeriod, paymentTypeLabel, periodLabel } from "@/features/membership/domain/membership";

import type { BadgeTone } from "./payment-history";

export type MembershipRecord = {
  id: string;
  // Null when she can no longer read the plan (it is off sale).
  planTitle: string | null;
  period: MembershipPeriod;
  paymentType: MembershipPaymentType;
  status: string;
  // YYYY-MM-DD
  startsOn: string;
  endsOn: string;
  autoRenew: boolean;
  subscriptionId: string | null;
};

export type AutoRenewView = { on: boolean; action: string; note: string };
export type MembershipRow = {
  id: string;
  title: string;
  detail: string;
  endsOn: string;
  badge: { label: string; tone: BadgeTone };
  // Only an active subscription has the switch.
  autoRenew: AutoRenewView | null;
};

const DATE = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

function formatDay(day: string): string {
  return DATE.format(new Date(`${day}T00:00:00Z`)).replace(/\./g, "").replace(/ de /g, " ");
}

type Standing = "active" | "upcoming" | "ended" | "refunded";

function standingOf(record: MembershipRecord, today: string): Standing {
  if (record.status === "refunded") return "refunded";
  if (record.endsOn < today) return "ended";
  return record.startsOn > today ? "upcoming" : "active";
}

const BADGES: Record<Standing, MembershipRow["badge"]> = {
  active: { label: "Activa", tone: "success" },
  upcoming: { label: "Por comenzar", tone: "warning" },
  ended: { label: "Terminada", tone: "muted" },
  refunded: { label: "Reembolsada", tone: "muted" },
};

const ORDER: Record<Standing, number> = { active: 0, upcoming: 1, ended: 2, refunded: 3 };

function autoRenewOf(record: MembershipRecord, standing: Standing): AutoRenewView | null {
  if (record.paymentType !== "card_recurring" || !record.subscriptionId || standing !== "active") return null;
  const until = formatDay(record.endsOn);
  return record.autoRenew
    ? {
        on: true,
        action: "Desactivar renovación automática",
        note: `Se renueva automáticamente al terminar tu periodo. Si la desactivas, conservas tu acceso hasta el ${until}.`,
      }
    : {
        on: false,
        action: "Activar renovación automática",
        note: `No se renovará. Conservas tu acceso hasta el ${until} y después termina.`,
      };
}

// Active first, then upcoming, ended and refunded; the latest end first within each.
export function presentMemberships(records: MembershipRecord[], today: string): MembershipRow[] {
  return records
    .map((record) => ({ record, standing: standingOf(record, today) }))
    .sort((a, b) => ORDER[a.standing] - ORDER[b.standing] || b.record.endsOn.localeCompare(a.record.endsOn))
    .map(({ record, standing }) => ({
      id: record.id,
      title: record.planTitle ?? "Membresía",
      detail: `${periodLabel(record.period)} · ${paymentTypeLabel(record.paymentType)}`,
      endsOn: `Hasta el ${formatDay(record.endsOn)}`,
      badge: BADGES[standing],
      autoRenew: autoRenewOf(record, standing),
    }));
}
