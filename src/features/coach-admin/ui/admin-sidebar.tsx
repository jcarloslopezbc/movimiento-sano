import Link from "next/link";
import { connection } from "next/server";

import { requireStaff } from "@/features/profiles/ui/require-staff";
import { InstallGuide } from "@/features/install/ui/install-guide";
import { membershipsEnabled } from "@/shared/infrastructure/memberships-enabled";

import { AdminNav } from "./admin-nav";
import { countUnresolvedAlerts } from "./alert-data";
import { loadUnreadCount } from "@/features/notifications/infrastructure/student-inbox";

// The sidebar of the coach panel (odd/tasks/e7-check-ins.md S5). Layouts do not rerun on navigation, but
// Server Actions refresh this one, so the alerts badge follows. It authorizes on its own: a student who
// reaches the layout receives none of it (the staff check redirects before anything is rendered).
export async function AdminSidebar() {
  await connection();
  const { email, role } = await requireStaff();
  const alertCount = await countUnresolvedAlerts();
  // The notices bell (push-notifications S2): her own unread rows, read through her session so RLS
  // never crosses users; null keeps the sidebar standing when the count cannot be read.
  const unreadNotices = await loadUnreadCount();
  return (
    <aside className="flex shrink-0 flex-col justify-between gap-6 border-b border-border bg-muted p-4 md:min-h-screen md:w-60 md:border-r md:border-b-0">
      <div className="flex flex-col gap-6">
        <div className="px-1">
          <p className="font-display font-bold">Movimiento Sano</p>
          <p className="text-sm text-muted-foreground">Equipo</p>
        </div>
        <AdminNav alertCount={alertCount} memberships={membershipsEnabled()} unreadNotices={unreadNotices} />
      </div>
      <div className="flex flex-col gap-2 border-t border-border px-1 pt-4 text-sm">
        <p className="break-all text-muted-foreground">
          {email} ({role})
        </p>
        <Link href="/app" className="inline-flex min-h-11 items-center font-bold underline-offset-4 hover:underline">
          Ir a la app
        </Link>
        {/* Installs the panel's own manifest (/admin.webmanifest), not the student app. */}
        <InstallGuide variant="auth" />
      </div>
    </aside>
  );
}
