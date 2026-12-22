import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { loadInbox } from "@/features/notifications/infrastructure/student-inbox";
import { InboxScreen } from "@/features/notifications/ui/inbox-view";
import { requireOnboarded } from "@/features/onboarding/ui/require-onboarded";

export const metadata: Metadata = {
  title: "Avisos",
};

// Her inbox (push-notifications T3): what she missed is always here, push is only the bell. The
// proxy guarantees a session; a student who owes the onboarding is sent there first. Per-request
// content sits in its own Suspense boundary so the page still prerenders (odd/tasks/e23 style).
async function Inbox() {
  await connection();
  await requireOnboarded();
  const inbox = await loadInbox();
  return <InboxScreen items={inbox.items} unreadCount={inbox.unreadCount} />;
}

export default function AvisosPage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 pb-10 pt-10">
      <header className="flex items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <p className="eyebrow">Tu bandeja</p>
          <h1 className="text-3xl">Avisos</h1>
        </div>
      </header>
      <Suspense>
        <Inbox />
      </Suspense>
    </main>
  );
}
