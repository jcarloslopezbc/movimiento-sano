import { ChartLine, Dumbbell, LayoutGrid, SquarePlay, UserRound, type LucideIcon } from "lucide-react";
import Link from "next/link";

import { STUDENT_NAV, type StudentTab } from "./student-nav-paths";

const ICONS: Record<StudentTab, LucideIcon> = {
  "/app": Dumbbell,
  "/app/programas": LayoutGrid,
  "/app/progreso": ChartLine,
  "/app/biblioteca": SquarePlay,
  "/app/cuenta": UserRound,
};

// Static stand-in for the bottom bar while the unread count streams in (push-notifications T11,
// R3-002): same markup and links, no pathname hook (a hook in a Suspense fallback breaks the
// prerendering of dynamic routes), so the bar never blinks out while the badge loads.
export function StudentBottomNavSkeleton() {
  return (
    <>
      <div aria-hidden="true" className="h-(--student-nav-height) shrink-0" />
      <nav
        aria-label="Navegación principal"
        className="fixed inset-x-0 bottom-0 z-30 border-t bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur"
      >
        <ul className="mx-auto grid h-17 max-w-2xl grid-cols-5">
          {STUDENT_NAV.map((tab) => {
            const Icon = ICONS[tab.href];
            return (
              <li key={tab.href} className="flex">
                <Link
                  href={tab.href}
                  className="flex min-h-11 flex-1 flex-col items-center justify-center gap-1 text-xs font-bold text-muted-foreground hover:text-foreground"
                >
                  <Icon aria-hidden="true" className="size-5.5" strokeWidth={2} />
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
