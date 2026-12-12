import type { Metadata } from "next";

import { OfflineLinkGuard } from "@/features/student-shell/ui/offline-link-guard";
import { StudentBottomNav } from "@/features/student-shell/ui/student-bottom-nav";
import { AppOutdatedNotice } from "@/features/workout-session/ui/app-outdated-notice";
import { OfflineToday } from "@/features/workout-session/ui/offline-today-view";

export const metadata: Metadata = {
  title: "Hoy",
};

// Today without a connection (odd/tasks/e20-offline-today.md S3): a static page that renders her
// workout from the phone's copy of her week, so the service worker can keep it ready offline and
// show it for /app. With the student tabs, as Today (S5).
export default function OfflineTodayPage() {
  return (
    <>
      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 pb-10">
        <OfflineToday />
      </main>
      <StudentBottomNav pathname="/app" />
      <OfflineLinkGuard />
      <AppOutdatedNotice />
    </>
  );
}
