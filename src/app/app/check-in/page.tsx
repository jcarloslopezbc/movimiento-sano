import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { loadCheckIn } from "@/features/check-ins/ui/check-in-data";
import { CheckInView } from "@/features/check-ins/ui/check-in-view";
import { requireOnboarded } from "@/features/onboarding/ui/require-onboarded";

export const metadata: Metadata = {
  title: "Check-in semanal",
};

type Props = { searchParams: Promise<{ listo?: string | string[] }> };

async function CheckIn({ searchParams }: Props) {
  // Per-request content: her enrollment, week and check-in.
  await connection();
  await requireOnboarded();
  const { listo } = await searchParams;
  return <CheckInView page={await loadCheckIn()} saved={listo === "1"} />;
}

export default function CheckInPage(props: Props) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 pb-10">
      <Suspense>
        <CheckIn {...props} />
      </Suspense>
    </main>
  );
}
