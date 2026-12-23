import { Suspense } from "react";

import { InstallGuide } from "@/features/install/ui/install-guide";
import { OfflineLinkGuard } from "@/features/student-shell/ui/offline-link-guard";
import { StudentBottomNavWithUnread } from "@/features/student-shell/ui/student-bottom-nav-unread";
import { AppOutdatedNotice } from "@/features/workout-session/ui/app-outdated-notice";

// The student app shell: every screen under /app gets the bottom tabs (hidden in onboarding and
// the purchase). The tabs read the pathname, so they sit in Suspense for routes with a dynamic
// param (the transfer reference) and the rest of each page still prerenders. Offline, links to the
// other screens show a notice instead (odd/tasks/e20-offline-today.md S5).
// The unread-notice dot on Cuenta is read inside the Suspense boundary below (push-notifications
// T3, T10), so the shell of every screen still prerenders; a null count keeps the bar standing.
export default function StudentLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {/* Guided PWA install on first entry; dismissible and in the page flow, never over the
          content or the bottom tabs (odd/tasks/app-launch-sale.md T4). */}
      <InstallGuide />
      {children}
      <Suspense>
        <StudentBottomNavWithUnread />
      </Suspense>
      <OfflineLinkGuard />
      <AppOutdatedNotice />
    </>
  );
}
