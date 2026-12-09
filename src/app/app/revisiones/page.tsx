import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { loadStudentReviews } from "@/features/technique-review/ui/student-reviews-data";
import { StudentReviewsView } from "@/features/technique-review/ui/student-reviews-view";

export const metadata: Metadata = { title: "Revisión de técnica" };

// Paid technique reviews (odd/tasks/e15-technique-review.md). The proxy guarantees a session here.
async function Reviews({ searchParams }: PageProps<"/app/revisiones">) {
  // Per-request content: her reviews and the current price.
  await connection();
  const page = await loadStudentReviews();
  if (!page) return null;
  const { pago } = await searchParams;
  return <StudentReviewsView page={page} justPaid={pago === "exito"} />;
}

export default function ReviewsPage(props: PageProps<"/app/revisiones">) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 pb-10">
      <Suspense>
        <Reviews {...props} />
      </Suspense>
    </main>
  );
}
