import { describe, expect, it } from "vitest";

import { alertFilterHref, type AlertRecord, describeAlert, filterAlerts, parseAlertFilter, summarizeUnresolved } from "./alerts";

function alert(overrides: Partial<AlertRecord>): AlertRecord {
  return {
    id: "a1",
    userId: "u1",
    student: "ana@example.com",
    kind: "pain_reported",
    status: "open",
    payload: {},
    createdAt: "2026-12-04T13:00:00Z",
    acknowledgedAt: null,
    resolvedAt: null,
    note: null,
    checkInNote: null,
    ...overrides,
  };
}

describe("parseAlertFilter", () => {
  it("defaults to every kind and the unresolved alerts", () => {
    expect(parseAlertFilter({})).toEqual({ kind: "all", status: "unresolved" });
  });

  it("reads the kind and the status from the query", () => {
    expect(parseAlertFilter({ tipo: "inactive", estado: "resolved" })).toEqual({ kind: "inactive", status: "resolved" });
  });

  it("falls back to the defaults for values it does not know, and takes the first of a repeated one", () => {
    expect(parseAlertFilter({ tipo: "nope", estado: ["acknowledged", "open"] })).toEqual({ kind: "all", status: "acknowledged" });
    expect(parseAlertFilter({ tipo: ["bad"], estado: "x" })).toEqual({ kind: "all", status: "unresolved" });
  });
});

describe("filterAlerts", () => {
  const list = [
    alert({ id: "1", kind: "pain_reported", status: "open" }),
    alert({ id: "2", kind: "high_fatigue_streak", status: "acknowledged" }),
    alert({ id: "3", kind: "inactive", status: "resolved" }),
    alert({ id: "4", kind: "inactive", status: "open" }),
  ];
  const ids = (filter: Parameters<typeof filterAlerts>[1]) => filterAlerts(list, filter).map((a) => a.id);

  it("unresolved keeps open and reviewed alerts", () => {
    expect(ids({ kind: "all", status: "unresolved" })).toEqual(["1", "2", "4"]);
  });
  it("filters by exact status", () => {
    expect(ids({ kind: "all", status: "open" })).toEqual(["1", "4"]);
    expect(ids({ kind: "all", status: "acknowledged" })).toEqual(["2"]);
    expect(ids({ kind: "all", status: "resolved" })).toEqual(["3"]);
  });
  it("combines kind and status", () => {
    expect(ids({ kind: "inactive", status: "unresolved" })).toEqual(["4"]);
    expect(ids({ kind: "inactive", status: "resolved" })).toEqual(["3"]);
  });
});

describe("summarizeUnresolved", () => {
  it("counts the unresolved alerts, reviewed ones included, per kind", () => {
    const summary = summarizeUnresolved([
      alert({ kind: "pain_reported", status: "open" }),
      alert({ kind: "pain_reported", status: "acknowledged" }),
      alert({ kind: "high_fatigue_streak", status: "open" }),
      alert({ kind: "inactive", status: "resolved" }),
    ]);
    expect(summary).toEqual({ total: 3, byKind: { pain_reported: 2, high_fatigue_streak: 1, inactive: 0 } });
  });
});

describe("describeAlert", () => {
  it("names the pain zones, the block and week and shows the check-in note", () => {
    const text = describeAlert(
      alert({ payload: { pain_zones: ["Lumbar", "Cadera"], scope: "week", block_position: 3, week: 2 }, checkInNote: "Tensión al bajar" }),
    );
    expect(text).toEqual({ label: "Dolor reportado · Lumbar y Cadera", where: "Bloque 3 · Semana 2", detail: "Tensión al bajar" });
  });

  it("joins three zones and labels the monthly close", () => {
    const text = describeAlert(alert({ payload: { pain_zones: ["Lumbar", "Rodilla", "Cadera"], scope: "month", block_position: 1, week: 4 } }));
    expect(text.label).toBe("Dolor reportado · Lumbar, Rodilla y Cadera");
    expect(text.where).toBe("Bloque 1 · Cierre mensual");
    expect(text.detail).toBeNull();
  });

  it("describes the fatigue streak with its thresholds", () => {
    expect(describeAlert(alert({ kind: "high_fatigue_streak", payload: { weeks: 2, threshold: 8 } }))).toEqual({
      label: "Fatiga ≥ 8/10 · 2 semanas",
      where: null,
      detail: null,
    });
  });

  it("describes inactivity with the days and the last activity", () => {
    expect(describeAlert(alert({ kind: "inactive", payload: { days: 12, last_active_on: "2026-11-22" } }))).toEqual({
      label: "Inactividad · 12 días sin registrar",
      where: null,
      detail: "Última actividad: 22 de noviembre",
    });
  });

  it("survives a payload that lacks the expected keys", () => {
    expect(describeAlert(alert({ kind: "inactive", payload: {} })).label).toBe("Inactividad");
    expect(describeAlert(alert({ kind: "pain_reported", payload: {} })).label).toBe("Dolor reportado");
    expect(describeAlert(alert({ kind: "high_fatigue_streak", payload: {} })).label).toBe("Fatiga alta");
  });
});

describe("alertFilterHref", () => {
  it("leaves the defaults out of the address", () => {
    expect(alertFilterHref({ kind: "all", status: "unresolved" })).toBe("/admin#alertas");
  });
  it("writes the kind and the status that differ, and parseAlertFilter reads them back", () => {
    const href = alertFilterHref({ kind: "pain_reported", status: "resolved" });
    expect(href).toBe("/admin?tipo=pain_reported&estado=resolved#alertas");
    const query = Object.fromEntries(new URL(href, "http://x").searchParams);
    expect(parseAlertFilter(query)).toEqual({ kind: "pain_reported", status: "resolved" });
  });
});
