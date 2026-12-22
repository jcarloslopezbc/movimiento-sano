"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { adminNav, isCurrent, noticesBadgeFor } from "./admin-nav-paths";

type NavItem = { href: string; label: string; badge?: number };

export function AdminNav({
  alertCount,
  memberships,
  unreadNotices = null,
}: {
  alertCount: number;
  memberships: boolean;
  unreadNotices?: number | null;
}) {
  const pathname = usePathname();
  const items: NavItem[] = adminNav(memberships).map((item) => ({
    ...item,
    badge: noticesBadgeFor(item.href, unreadNotices, alertCount),
  }));
  return (
    <nav aria-label="Menú del panel" className="flex flex-row flex-wrap gap-1.5 md:flex-col">
      {items.map((item) => {
        const current = isCurrent(item.href, pathname);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={current ? "page" : undefined}
            className={`flex min-h-11 items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm font-bold ${current ? "border border-border bg-card text-foreground shadow-sm" : "text-muted-foreground hover:bg-card/70 hover:text-foreground"}`}
          >
            {item.label}
            {item.badge && item.badge > 0 ? (
              <span
                aria-label={item.href === "/admin/avisos" ? `${item.badge} avisos sin leer` : `${item.badge} alertas sin resolver`}
                className="rounded-full bg-primary px-2 py-0.5 text-xs tabular-nums text-primary-foreground"
              >
                {item.badge}
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}
