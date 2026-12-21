import { describe, expect, it } from "vitest";

import { ADMIN_NAV, isCurrent } from "./admin-nav-paths";

describe("admin navigation", () => {
  it("links every existing admin section", () => {
    expect(ADMIN_NAV.map((item) => item.href)).toEqual(
      expect.arrayContaining(["/admin", "/admin/biblioteca", "/admin/ejercicios", "/admin/inscripciones", "/admin/pagos", "/admin/programas", "/admin/alertas", "/admin/asistente", "/admin/soporte", "/admin/diario", "/admin/habitos"]),
    );
  });

  it("links the memberships section after the programs, and keeps the previous entries in order", () => {
    const hrefs = ADMIN_NAV.map((item) => item.href);
    expect(hrefs).toContain("/admin/membresias");
    expect(hrefs.indexOf("/admin/membresias")).toBe(hrefs.indexOf("/admin/programas") + 1);
    expect(hrefs.filter((href) => href !== "/admin/membresias")).toEqual([
      "/admin", "/admin/programas", "/admin/ejercicios", "/admin/biblioteca", "/admin/inscripciones", "/admin/diario",
      "/admin/habitos", "/admin/revisiones", "/admin/pagos", "/admin/alertas", "/admin/asistente", "/admin/soporte",
    ]);
    expect(isCurrent("/admin/membresias", "/admin/membresias/abc")).toBe(true);
  });

  it("marks the home only on /admin itself", () => {
    expect(isCurrent("/admin", "/admin")).toBe(true);
    expect(isCurrent("/admin", "/admin/pagos")).toBe(false);
  });

  it("marks a section on its page and its subpages, and not a sibling that shares a prefix", () => {
    expect(isCurrent("/admin/programas", "/admin/programas")).toBe(true);
    expect(isCurrent("/admin/programas", "/admin/programas/abc/bloques/1")).toBe(true);
    expect(isCurrent("/admin/pagos", "/admin/pagos-extra")).toBe(false);
    expect(isCurrent("/admin/alertas", "/admin/biblioteca")).toBe(false);
  });
});

describe("admin navigation while memberships are hidden", () => {
  it("drops only the memberships section", async () => {
    const { adminNav } = await import("./admin-nav-paths");
    expect(adminNav(true)).toEqual(ADMIN_NAV);
    expect(adminNav(false).map((item) => item.href)).toEqual(ADMIN_NAV.map((item) => item.href).filter((href) => href !== "/admin/membresias"));
  });
});
