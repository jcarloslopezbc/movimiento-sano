import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { requireStaff } from "@/features/profiles/ui/require-staff";
import { loadInbox } from "@/features/notifications/infrastructure/student-inbox";
import { readWebPushEnv } from "@/features/notifications/infrastructure/web-push-sender";
import { EnableNotifications } from "@/features/notifications/ui/enable-notifications";
import { InboxScreen } from "@/features/notifications/ui/inbox-view";

export const metadata: Metadata = {
  title: "Avisos",
};

// The staff inbox (push-notifications S2): what she missed is always here, the bell is only the
// push. Same list and read behaviour as the student /app/avisos; her session client and RLS keep
// the rows her own, so a staff user who also trains never sees anyone else's notices.
async function StaffInbox() {
  await connection();
  await requireStaff();
  const inbox = await loadInbox();
  return (
    <>
      <InboxScreen items={inbox.items} unreadCount={inbox.unreadCount} />
      {/* The activation of notices on this device (push-notifications S5): the VAPID public key is
          read here, per request; without keys the card stays quiet and the inbox still works.
          Staff wording: this device, the facts staff notices carry (T11 R3-005). */}
      <EnableNotifications publicKey={readWebPushEnv()?.publicKey ?? null} audience="staff" />
    </>
  );
}

export default function AdminAvisosPage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 pb-10 pt-10">
      <header className="flex flex-col gap-1">
        <p className="eyebrow">Tu bandeja</p>
        <h1 className="text-3xl">Avisos</h1>
      </header>
      <Suspense>
        <StaffInbox />
      </Suspense>
    </main>
  );
}
