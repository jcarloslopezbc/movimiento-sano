export const ADMIN_NAV: ReadonlyArray<{ href: string; label: string }> = [
  { href: "/admin", label: "Inicio / Alertas" },
  { href: "/admin/programas", label: "Programas" },
  { href: "/admin/membresias", label: "Membresías" },
  { href: "/admin/ejercicios", label: "Ejercicios" },
  { href: "/admin/biblioteca", label: "Biblioteca" },
  { href: "/admin/inscripciones", label: "Inscripciones" },
  { href: "/admin/diario", label: "Diario" },
  { href: "/admin/habitos", label: "Hábitos" },
  { href: "/admin/revisiones", label: "Revisiones" },
  { href: "/admin/pagos", label: "Pagos" },
  { href: "/admin/mensajes", label: "Mensajes" },
  { href: "/admin/avisos", label: "Avisos" },
  { href: "/admin/alertas", label: "Umbrales de alertas" },
  { href: "/admin/asistente", label: "Asistente" },
  { href: "/admin/soporte", label: "Soporte" },
];

// The section a path belongs to: "/admin" only for itself, the others also for their subpages.
export function isCurrent(href: string, pathname: string): boolean {
  return href === "/admin" ? pathname === "/admin" : pathname === href || pathname.startsWith(`${href}/`);
}

// The sections to show: "Membresías" only while memberships are on (src/shared/infrastructure/memberships-enabled.ts).
export function adminNav(memberships: boolean): ReadonlyArray<{ href: string; label: string }> {
  return memberships ? ADMIN_NAV : ADMIN_NAV.filter((item) => item.href !== "/admin/membresias");
}

// Which entry carries which badge (push-notifications S2): the unread notices on Avisos and the
// unresolved alerts on home. A count of 0, or one the server could not read, draws nothing. The
// messages composer (T9b) carries no badge on purpose: its news live in its own page.
export function noticesBadgeFor(
  href: string,
  unreadNotices: number | null,
  unresolvedAlerts: number,
): number | undefined {
  if (href === "/admin/mensajes") return undefined;
  if (href === "/admin/avisos") return unreadNotices && unreadNotices > 0 ? unreadNotices : undefined;
  if (href === "/admin") return unresolvedAlerts > 0 ? unresolvedAlerts : undefined;
  return undefined;
}
