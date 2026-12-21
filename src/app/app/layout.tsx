import { Suspense } from "react";

import { InstallGuide } from "@/features/install/ui/install-guide";
import { OfflineLinkGuard } from "@/features/student-shell/ui/offline-link-guard";
import { StudentBottomNav } from "@/features/student-shell/ui/student-bottom-nav";
import { AppOutdatedNotice } from "@/features/workout-session/ui/app-outdated-notice";

// The student app shell: every screen under /app gets the bottom tabs (hidden in onboarding and
// the purchase). The tabs read the pathname, so they sit in Suspense for routes with a dynamic
// param (the transfer reference) and the rest of each page still prerenders. Offline, links to the
// other screens show a notice instead (odd/tasks/e20-offline-today.md S5).
export default function StudentLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <Suspense>
        <StudentBottomNav />
      </Suspense>
      <OfflineLinkGuard />
      <AppOutdatedNotice />
      {/* Guided PWA install on first entry; dismissible, never blocks training (odd/tasks/app-launch-sale.md T4). */}
      <InstallGuide />
    </>
  );
}
