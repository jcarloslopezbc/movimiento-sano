// Coach alerts (odd/tasks/e7-check-ins.md S1, S4, S5): what the inbox shows and how it filters.
// Mirrors the `alert_kind` and `alert_status` enums in supabase/migrations.

export const ALERT_KINDS = ["pain_reported", "high_fatigue_streak", "inactive"] as const;
export type AlertKind = (typeof ALERT_KINDS)[number];

export const ALERT_STATUSES = ["open", "acknowledged", "resolved"] as const;
export type AlertStatus = (typeof ALERT_STATUSES)[number];

export type AlertRecord = {
  id: string;
  userId: string;
  student: string;
  kind: AlertKind;
  status: AlertStatus;
  payload: Record<string, unknown>;
  createdAt: string;
  acknowledgedAt: string | null;
  resolvedAt: string | null;
  note: string | null;
  // The note the student wrote in the check-in that raised it, when there is one.
  checkInNote: string | null;
};

// "unresolved" is open plus reviewed: a reviewed alert is still the coach's to close.
export const STATUS_FILTERS = ["unresolved", "open", "acknowledged", "resolved"] as const;
export type StatusFilter = (typeof STATUS_FILTERS)[number];
export type AlertFilter = { kind: AlertKind | "all"; status: StatusFilter };

export const DEFAULT_FILTER: AlertFilter = { kind: "all", status: "unresolved" };

type Query = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

// Filters live in the URL (`?tipo=…&estado=…`), so a reload or a shared link keeps them.
export function parseAlertFilter(query: Query): AlertFilter {
  const kind = first(query.tipo);
  const status = first(query.estado);
  return {
    kind: ALERT_KINDS.find((candidate) => candidate === kind) ?? DEFAULT_FILTER.kind,
    status: STATUS_FILTERS.find((candidate) => candidate === status) ?? DEFAULT_FILTER.status,
  };
}

// The inbox address for a filter; the defaults stay out of the URL.
export function alertFilterHref(filter: AlertFilter): string {
  const query = new URLSearchParams();
  if (filter.kind !== DEFAULT_FILTER.kind) query.set("tipo", filter.kind);
  if (filter.status !== DEFAULT_FILTER.status) query.set("estado", filter.status);
  const text = query.toString();
  return text ? `/admin?${text}#alertas` : "/admin#alertas";
}

export function isUnresolved(status: AlertStatus): boolean {
  return status !== "resolved";
}

export function filterAlerts(alerts: AlertRecord[], filter: AlertFilter): AlertRecord[] {
  return alerts.filter((alert) => {
    if (filter.kind !== "all" && alert.kind !== filter.kind) return false;
    return filter.status === "unresolved" ? isUnresolved(alert.status) : alert.status === filter.status;
  });
}

export type UnresolvedSummary = { total: number; byKind: Record<AlertKind, number> };

export function summarizeUnresolved(alerts: AlertRecord[]): UnresolvedSummary {
  const byKind: Record<AlertKind, number> = { pain_reported: 0, high_fatigue_streak: 0, inactive: 0 };
  let total = 0;
  for (const alert of alerts) {
    if (!isUnresolved(alert.status)) continue;
    byKind[alert.kind] += 1;
    total += 1;
  }
  return { total, byKind };
}

function listZones(zones: string[]): string {
  if (zones.length <= 1) return zones.join("");
  return `${zones.slice(0, -1).join(", ")} y ${zones[zones.length - 1]}`;
}

function number(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

const DATE = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "long", timeZone: "UTC" });

export type AlertText = { label: string; where: string | null; detail: string | null };

// The badge, the place in the program and the extra line of an alert row (copy of the Stitch screen).
export function describeAlert(alert: AlertRecord): AlertText {
  const payload = alert.payload;
  if (alert.kind === "pain_reported") {
    const zones = Array.isArray(payload.pain_zones) ? payload.pain_zones.filter((zone): zone is string => typeof zone === "string") : [];
    const block = number(payload.block_position);
    const week = number(payload.week);
    const place = payload.scope === "month" ? "Cierre mensual" : week === null ? null : `Semana ${week}`;
    return {
      label: zones.length > 0 ? `Dolor reportado · ${listZones(zones)}` : "Dolor reportado",
      where: block === null ? null : place ? `Bloque ${block} · ${place}` : `Bloque ${block}`,
      detail: alert.checkInNote,
    };
  }
  if (alert.kind === "high_fatigue_streak") {
    const weeks = number(payload.weeks);
    const threshold = number(payload.threshold);
    return {
      label: weeks !== null && threshold !== null ? `Fatiga ≥ ${threshold}/10 · ${weeks} semanas` : "Fatiga alta",
      where: null,
      detail: null,
    };
  }
  const days = number(payload.days);
  const lastActive = typeof payload.last_active_on === "string" && /^\d{4}-\d{2}-\d{2}$/.test(payload.last_active_on) ? payload.last_active_on : null;
  return {
    label: days === null ? "Inactividad" : `Inactividad · ${days} días sin registrar`,
    where: null,
    detail: lastActive ? `Última actividad: ${DATE.format(new Date(`${lastActive}T00:00:00Z`))}` : null,
  };
}
