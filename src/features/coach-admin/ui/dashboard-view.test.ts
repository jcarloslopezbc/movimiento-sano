import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { RecentStudent } from "@/features/alerts/application/read-dashboard";

import { KpiCards, RecentStudents } from "./dashboard-view";

const base: RecentStudent = {
  userId: "u1",
  student: "ana@example.com",
  programTitle: "Sistema de Fuerza Progresiva",
  startsOn: "2027-01-15",
  notStarted: true,
  blockPosition: null,
  week: null,
  environment: null,
  level: null,
  lastSessionAt: null,
  adherence: null,
  status: { label: "Por empezar", tone: "muted" },
};

const table = (students: RecentStudent[]) => renderToStaticMarkup(createElement(RecentStudents, { students }));

describe("coach dashboard copy", () => {
  it("counts active students with the 'Con inscripción activa' note", () => {
    const markup = renderToStaticMarkup(
      createElement(KpiCards, {
        kpis: {
          activeStudents: 2,
          averageAdherence: null,
          unresolved: { total: 0, byKind: { pain_reported: 0, high_fatigue_streak: 0, inactive: 0 } },
          pendingTransfers: { count: 0, totalMxn: 0 },
        },
      }),
    );
    expect(markup).toContain("Con inscripción activa");
    expect(markup).not.toContain("Con inscripción vigente");
  });

  it("shows a pre-start student as 'Empieza el <date>' with her status pill", () => {
    const markup = table([base]);
    expect(markup).toContain("Empieza el 15 ene 2027");
    expect(markup).toContain("Por empezar");
    expect(markup).not.toContain("Aún sin bloque");
    expect(table([{ ...base, status: { label: "Alerta dolor", tone: "danger" } }])).toContain("Alerta dolor");
  });

  it("keeps started students' block and the empty state as they were", () => {
    const started: RecentStudent = {
      ...base,
      notStarted: false,
      blockPosition: 2,
      week: 4,
      adherence: 75,
      status: { label: "Sin alertas", tone: "success" },
    };
    expect(table([started])).toContain("Bloque 2 · Sem 4");
    expect(table([{ ...started, blockPosition: null, week: null }])).toContain("Aún sin bloque");
    expect(table([])).toContain("Todavía no hay alumnas con inscripción activa.");
  });
});
