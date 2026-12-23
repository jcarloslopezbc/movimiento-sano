import { describe, expect, it } from "vitest";

import { adminNav, isCurrent, ADMIN_NAV, noticesBadgeFor } from "./admin-nav-paths";

describe("admin navigation", () => {
  it("links every existing admin section", () => {
    expect(ADMIN_NAV.map((item) => item.href)).toEqual(
      expect.arrayContaining(["/admin", "/admin/biblioteca", "/admin/ejercicios", "/admin/inscripciones", "/admin/pagos", "/admin/programas", "/admin/alertas", "/admin/asistente", "/admin/soporte", "/admin/diario", "/admin/habitos", "/admin/avisos"]),
    );
  });

  it("words the notices entry and points it to the staff inbox", () => {
    const item = ADMIN_NAV.find((entry) => entry.href === "/admin/avisos");
    expect(item).toEqual({ href: "/admin/avisos", label: "Avisos" });
  });

  // Push-notifications T9b: S3.
  it("words the messages entry and points it to the composer", () => {
    const item = ADMIN_NAV.find((entry) => entry.href === "/admin/mensajes");
    expect(item).toEqual({ href: "/admin/mensajes", label: "Mensajes" });
  });

  it("keeps the messages entry next to the notices, after the payments", () => {
    const hrefs = ADMIN_NAV.map((item) => item.href);
    expect(hrefs.indexOf("/admin/mensajes")).toBe(hrefs.indexOf("/admin/pagos") + 1);
    expect(hrefs.indexOf("/admin/avisos")).toBe(hrefs.indexOf("/admin/mensajes") + 1);
    expect(isCurrent("/admin/mensajes", "/admin/mensajes")).toBe(true);
  });

  it("keeps the notices entry between the messages and the alert thresholds", () => {
    const hrefs = ADMIN_NAV.map((item) => item.href);
    expect(hrefs.indexOf("/admin/avisos")).toBe(hrefs.indexOf("/admin/mensajes") + 1);
    expect(hrefs.indexOf("/admin/alertas")).toBe(hrefs.indexOf("/admin/avisos") + 1);
  });

  it("links the memberships section after the programs, and keeps the previous entries in order", () => {
    const hrefs = ADMIN_NAV.map((item) => item.href);
    expect(hrefs).toContain("/admin/membresias");
    expect(hrefs.indexOf("/admin/membresias")).toBe(hrefs.indexOf("/admin/programas") + 1);
    expect(hrefs.filter((href) => href !== "/admin/membresias")).toEqual([
      "/admin", "/admin/programas", "/admin/ejercicios", "/admin/biblioteca", "/admin/inscripciones", "/admin/diario",
      "/admin/habitos", "/admin/revisiones", "/admin/pagos", "/admin/mensajes", "/admin/avisos", "/admin/alertas", "/admin/asistente", "/admin/soporte",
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
    expect(isCurrent("/admin/avisos", "/admin/avisos")).toBe(true);
  });

  it("puts the unread-notice badge on the notices entry only", () => {
    const items = adminNav(true).map((item) => ({ ...item, badge: noticesBadgeFor(item.href, 7, 3) }));
    expect(items.find((item) => item.href === "/admin/avisos")?.badge).toBe(7);
    expect(items.find((item) => item.href === "/admin")?.badge).toBe(3);
    expect(items.filter((item) => item.badge !== undefined).map((item) => item.href)).toEqual(["/admin", "/admin/avisos"]);
  });

  it("never draws a badge on the messages entry, even with counts on the table", () => {
    expect(noticesBadgeFor("/admin/mensajes", 7, 3)).toBeUndefined();
    expect(noticesBadgeFor("/admin/mensajes", null, 0)).toBeUndefined();
  });

  it("never draws a badge when the count is zero or unreadable", () => {
    expect(noticesBadgeFor("/admin/avisos", 0, 0)).toBeUndefined();
    expect(noticesBadgeFor("/admin/avisos", null, 0)).toBeUndefined();
    expect(noticesBadgeFor("/admin", 0, 0)).toBeUndefined();
    expect(noticesBadgeFor("/admin/pagos", 4, 2)).toBeUndefined();
  });
});

describe("admin navigation while memberships are hidden", () => {
  it("drops only the memberships section", async () => {
    const { adminNav } = await import("./admin-nav-paths");
    expect(adminNav(true)).toEqual(ADMIN_NAV);
    expect(adminNav(false).map((item) => item.href)).toEqual(ADMIN_NAV.map((item) => item.href).filter((href) => href !== "/admin/membresias"));
  });
});
