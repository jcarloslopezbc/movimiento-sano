import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { loadReviewInbox } from "@/features/technique-review/ui/review-inbox-data";
import { ReviewInboxView } from "@/features/technique-review/ui/review-inbox-view";
import { loadReviewSettingsPage } from "@/features/technique-review/ui/review-settings-data";
import { ReviewSettingsForm } from "@/features/technique-review/ui/review-settings-form";
import { Card, CardContent } from "@/shared/ui/primitives/card";

export const metadata: Metadata = { title: "Revisiones de técnica" };

// Paid technique reviews (odd/tasks/e15-technique-review.md). Rendered only after the staff check
// inside the loaders.
async function Reviews() {
  await connection();
  const [settings, inbox] = await Promise.all([loadReviewSettingsPage(), loadReviewInbox()]);
  return (
    <>
      <h1 className="text-3xl">Revisiones de técnica</h1>
      <ReviewInboxView inbox={inbox} />
      <Card>
        <CardContent className="flex flex-col gap-4">
          <h2 className="text-xl">Precio</h2>
          {settings ? (
            <ReviewSettingsForm settings={settings} />
          ) : (
            <p role="alert">No pudimos cargar el precio. Intenta de nuevo en un momento.</p>
          )}
        </CardContent>
      </Card>
    </>
  );
}

export default function ReviewsPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-10">
      <Suspense>
        <Reviews />
      </Suspense>
    </main>
  );
}
