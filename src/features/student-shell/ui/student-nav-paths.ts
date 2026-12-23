// The student bottom navigation from the Stitch design: five tabs (Programas: what she bought and
// what is on sale), the check-in under "Hoy". The inbox is not a tab anymore (push-notifications
// T10, L9): Avisos lives in her personal space, reached from Cuenta, and the Cuenta tab carries
// the unread dot.
export const STUDENT_NAV = [
  { href: "/app", label: "Hoy" },
  { href: "/app/programas", label: "Programas" },
  { href: "/app/progreso", label: "Progreso" },
  { href: "/app/biblioteca", label: "Biblioteca" },
  { href: "/app/cuenta", label: "Cuenta" },
] as const;

export type StudentTab = (typeof STUDENT_NAV)[number]["href"];

const within = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);

// The tab of a screen, or null when the screen belongs to none (the purchase).
export function currentTab(pathname: string): StudentTab | null {
  if (pathname === "/app" || within(pathname, "/app/check-in")) return "/app";
  // The inbox highlights her personal space: that is where Avisos lives now (T10).
  if (within(pathname, "/app/avisos")) return "/app/cuenta";
  return STUDENT_NAV.find((tab) => tab.href !== "/app" && within(pathname, tab.href))?.href ?? null;
}

// Onboarding and the purchase are focused flows: no tabs to leave them halfway.
export function showsStudentNav(pathname: string): boolean {
  return !within(pathname, "/app/onboarding") && !within(pathname, "/app/compra");
}

// Offline, a link to another screen of the app cannot open (odd/tasks/e20-offline-today.md S5):
// only Today can, from the phone's copy of her week.
export function needsConnection(url: URL, origin: string): boolean {
  return url.origin === origin && url.pathname !== "/app" && url.pathname !== "/app/" && within(url.pathname, "/app");
}
