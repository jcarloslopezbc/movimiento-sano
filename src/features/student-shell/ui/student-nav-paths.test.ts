import { describe, expect, it } from "vitest";

import { currentTab, needsConnection, showsStudentNav, STUDENT_NAV } from "./student-nav-paths";

describe("student bottom nav", () => {
  it("has the five tabs in order", () => {
    expect(STUDENT_NAV.map((tab) => [tab.label, tab.href])).toEqual([
      ["Hoy", "/app"],
      ["Programas", "/app/programas"],
      ["Progreso", "/app/progreso"],
      ["Biblioteca", "/app/biblioteca"],
      ["Cuenta", "/app/cuenta"],
    ]);
  });

  it("marks the tab of the current screen; the check-in belongs to Hoy", () => {
    expect(currentTab("/app")).toBe("/app");
    expect(currentTab("/app/check-in")).toBe("/app");
    expect(currentTab("/app/programas")).toBe("/app/programas");
    expect(currentTab("/app/progreso")).toBe("/app/progreso");
    expect(currentTab("/app/biblioteca")).toBe("/app/biblioteca");
    // The inbox left the bar (push-notifications T10): it lives in her personal space.
    expect(currentTab("/app/avisos")).toBe("/app/cuenta");
    expect(currentTab("/app/avisos/leida")).toBe("/app/cuenta");
    expect(currentTab("/app/cuenta")).toBe("/app/cuenta");
    expect(currentTab("/app/compra")).toBeNull();
  });

  it("is hidden during onboarding and the purchase flow", () => {
    expect(showsStudentNav("/app")).toBe(true);
    expect(showsStudentNav("/app/check-in")).toBe(true);
    expect(showsStudentNav("/app/avisos")).toBe(true);
    expect(showsStudentNav("/app/cuenta")).toBe(true);
    // The Programas tab is a normal screen of the app, not a focused flow.
    expect(showsStudentNav("/app/programas")).toBe(true);
    expect(showsStudentNav("/app/onboarding")).toBe(false);
    expect(showsStudentNav("/app/compra")).toBe(false);
    expect(showsStudentNav("/app/compra/transferencia/ABC123")).toBe(false);
    expect(showsStudentNav("/app/compras")).toBe(true);
  });
});

// odd/tasks/e20-offline-today.md S5: offline, only Today opens (from the phone).
describe("needsConnection", () => {
  const origin = "https://app.example";

  it("holds back the other screens of the app", () => {
    for (const path of ["/app/progreso", "/app/biblioteca", "/app/avisos", "/app/cuenta", "/app/programas", "/app/check-in", "/app/bienvenida", "/app/revisiones"]) {
      expect(needsConnection(new URL(path, origin), origin)).toBe(true);
    }
  });

  it("lets Today and pages outside the app through", () => {
    for (const path of ["/app", "/app/", "/app?dia=2&modo=casa", "/~offline", "/", "/applesauce"]) expect(needsConnection(new URL(path, origin), origin)).toBe(false);
    expect(needsConnection(new URL("https://other.example/app/progreso"), origin)).toBe(false);
  });
});
