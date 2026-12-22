"use client";

import { Bell, ChartLine, Dumbbell, LayoutGrid, SquarePlay, UserRound, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { currentTab, showsStudentNav, STUDENT_NAV, type StudentTab } from "./student-nav-paths";

const ICONS: Record<StudentTab, LucideIcon> = {
  "/app": Dumbbell,
  "/app/programas": LayoutGrid,
  "/app/progreso": ChartLine,
  "/app/biblioteca": SquarePlay,
  "/app/avisos": Bell,
  "/app/cuenta": UserRound,
};

// A badge never shows a double digit: past nine it says 9+ and stays a dot of its size.
const badgeLabel = (unreadCount: number) => (unreadCount > 9 ? "9+" : String(unreadCount));

// Fixed bottom tabs (Stitch "Navegación principal"). The spacer keeps page content and sticky
// bottom bars clear of it; its height is --student-nav-height (globals.css). `pathname`: the screen
// it stands for when that is not the route (Today offline, odd/tasks/e20-offline-today.md S5).
// `unreadCount`: the server's unread notices for her, as a badge on Avisos (push-notifications T3).
export function StudentBottomNav({
  pathname: shownPath,
  unreadCount = 0,
}: {
  pathname?: string;
  unreadCount?: number | null;
} = {}) {
  const routePath = usePathname();
  const pathname = shownPath ?? routePath;
  if (!showsStudentNav(pathname)) return null;
  const active = currentTab(pathname);
  return (
    <>
      <div aria-hidden="true" className="h-(--student-nav-height) shrink-0" />
      <nav
        aria-label="Navegación principal"
        className="fixed inset-x-0 bottom-0 z-30 border-t bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur"
      >
        <ul className="mx-auto grid h-17 max-w-2xl grid-cols-6">
          {STUDENT_NAV.map((tab) => {
            const Icon = ICONS[tab.href];
            const current = tab.href === active;
            return (
              <li key={tab.href} className="flex">
                <Link
                  href={tab.href}
                  aria-current={current ? "page" : undefined}
                  className={`flex min-h-11 flex-1 flex-col items-center justify-center gap-1 text-xs font-bold ${current ? "text-primary" : "text-muted-foreground hover:text-foreground"}`}
                >
                  <span className="relative">
                    <Icon aria-hidden="true" className="size-5.5" fill={current ? "currentColor" : "none"} fillOpacity={current ? 0.15 : 0} strokeWidth={current ? 2.4 : 2} />
                    {tab.href === "/app/avisos" && unreadCount ? (
                      <span
                        aria-hidden="true"
                        data-testid="avisos-badge"
                        className="absolute -right-2.5 -top-1.5 min-w-4 rounded-full bg-primary px-1 text-center text-[10px] leading-4 font-bold text-primary-foreground tabular-nums"
                      >
                        {badgeLabel(unreadCount)}
                      </span>
                    ) : null}
                  </span>
                  {tab.href === "/app/avisos" && unreadCount ? (
                    <span className="sr-only">{`Avisos, ${badgeLabel(unreadCount)} sin leer`}</span>
                  ) : null}
                  {tab.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}
