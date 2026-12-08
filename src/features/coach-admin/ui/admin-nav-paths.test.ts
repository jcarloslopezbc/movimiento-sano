import { describe, expect, it } from "vitest";

import { ADMIN_NAV, isCurrent } from "./admin-nav-paths";

describe("admin navigation", () => {
  it("links every existing admin section", () => {
    expect(ADMIN_NAV.map((item) => item.href)).toEqual(
      expect.arrayContaining(["/admin", "/admin/biblioteca", "/admin/ejercicios", "/admin/inscripciones", "/admin/pagos", "/admin/programas", "/admin/alertas", "/admin/asistente", "/admin/soporte", "/admin/diario", "/admin/habitos"]),
    );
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
