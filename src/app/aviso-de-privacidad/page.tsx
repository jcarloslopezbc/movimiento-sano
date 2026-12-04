import type { Metadata } from "next";

import { DraftNotice, PrivacyNotice } from "@/features/onboarding/ui/legal-texts";
import { Card, CardContent } from "@/shared/ui/primitives/card";

export const metadata: Metadata = {
  title: "Aviso de privacidad",
};

// Public: readable before signing in and linked from the onboarding (odd/tasks/e4-onboarding.md S3).
export default function PrivacyNoticePage() {
  return (
    <main className="flex flex-1 flex-col items-center gap-6 px-4 py-10">
      <Card className="w-full max-w-2xl">
        <CardContent className="flex flex-col gap-4">
          <p className="eyebrow">Movimiento Sano</p>
          <h1 className="text-3xl">Aviso de privacidad</h1>
          <DraftNotice />
          <PrivacyNotice />
        </CardContent>
      </Card>
    </main>
  );
}
