import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { requireOnboarded } from "@/features/onboarding/ui/require-onboarded";
import { loadProgress } from "@/features/progress/ui/progress-data";
import { ProgressView } from "@/features/progress/ui/progress-view";

export const metadata: Metadata = {
  title: "Mi progreso",
};

async function Progress() {
  // Per-request content: her enrollment, sessions and today's date.
  await connection();
  await requireOnboarded();
  return <ProgressView progress={await loadProgress()} />;
}

export default function ProgressPage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 pb-10">
      <Suspense>
        <Progress />
      </Suspense>
    </main>
  );
}
