import type { Metadata } from "next";
import { Suspense } from "react";

import { AdminSidebar } from "@/features/coach-admin/ui/admin-sidebar";

// Installing from /admin adds the panel as its own app: /admin.webmanifest sets start_url and id
// to /admin instead of the student /app.
export const metadata: Metadata = {
  applicationName: "Movimiento Sano · Panel",
  manifest: "/admin.webmanifest",
  appleWebApp: { capable: true, title: "Panel", statusBarStyle: "default" },
};

// The shell of the coach panel (odd/tasks/e7-check-ins.md S5). The sidebar renders inside Suspense
// and only after the staff check, so the static shell holds nothing a student could read; every
// page still calls requireStaff() itself (layouts do not rerun on navigation).
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-1 flex-col md:flex-row">
      <Suspense fallback={<div aria-hidden="true" className="shrink-0 bg-muted md:w-60" />}>
        <AdminSidebar />
      </Suspense>
      <div className="flex min-w-0 flex-1 flex-col">{children}</div>
    </div>
  );
}
