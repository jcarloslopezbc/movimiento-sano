import { VideoIcon } from "lucide-react";
import Link from "next/link";

import { formatPrice } from "@/features/enrollment/domain/storefront";
import { Badge } from "@/shared/ui/primitives/badge";
import { Card, CardContent } from "@/shared/ui/primitives/card";

import { formatReviewDate, formatReviewDeadline, reviewBadge, reviewStage } from "../domain/review";
import { ReviewPlayer } from "./review-player";
import { ReviewBuyButton } from "./review-buy-button";
import { ReviewUploadForm } from "./review-upload-form";
import type { StudentReviewsPage } from "./student-reviews-data";

// /app/revisiones (odd/tasks/e15-technique-review.md S1-S3): buy a review and follow her reviews.
export function StudentReviewsView({ page, justPaid }: { page: StudentReviewsPage; justPaid: boolean }) {
  const { settings, reviews, now } = page;
  return (
    <>
      <h1 className="text-3xl">Revisión de técnica</h1>
      {justPaid ? (
        <p role="status" className="rounded-2xl bg-success px-4 py-3 text-success-foreground">
          Recibimos tu pago. Si tu revisión aún no aparece abajo, recarga la página en unos segundos.
        </p>
      ) : null}
      <Card>
        <CardContent className="flex flex-col gap-3">
          <p>
            Graba un ejercicio, envíalo y tu coach te responde por escrito cómo mejorar tu técnica en un máximo de 3 días hábiles.
          </p>
          {settings?.isActive ? (
            <>
              <p className="font-display text-xl font-bold">{formatPrice(settings.priceMxn)} por revisión</p>
              <p className="text-sm text-muted-foreground">Pago solo con tarjeta. Cada pago incluye la revisión de un video.</p>
              <ReviewBuyButton />
            </>
          ) : (
            <p className="text-muted-foreground">Por ahora las revisiones no están a la venta.</p>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardContent className="flex flex-col gap-4">
          <h2 className="text-xl">Mis revisiones</h2>
          {reviews.length === 0 ? (
            <p className="text-muted-foreground">Aún no tienes revisiones.</p>
          ) : (
            <ul className="flex flex-col divide-y divide-border">
              {reviews.map((review) => {
                const badge = reviewBadge(review, now);
                const stage = reviewStage(review, now);
                return (
                  <li key={review.id} className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <p className="font-display font-bold">{review.exercise ?? "Revisión de técnica"}</p>
                        <p className="text-sm text-muted-foreground">Pagada el {formatReviewDate(review.paidAt)}</p>
                      </div>
                      <Badge variant={badge.tone}>{badge.label}</Badge>
                    </div>
                    {stage === "awaiting_upload" ? <ReviewUploadForm reviewId={review.id} /> : null}
                    {stage === "in_review" && review.dueAt ? (
                      <p className="text-sm">Tu coach te responde a más tardar el {formatReviewDeadline(review.dueAt)}.</p>
                    ) : null}
                    {stage === "in_process" ? (
                      <p className="text-sm">Tu revisión sigue en proceso. Tu coach te responderá en cuanto termine de revisarla.</p>
                    ) : null}
                    {review.videoUrl ? <ReviewPlayer url={review.videoUrl} title={`Tu video: ${review.exercise ?? "revisión"}`} /> : null}
                    {stage === "answered" && review.answer ? (
                      <div className="flex flex-col gap-1 rounded-xl bg-muted px-4 py-3">
                        <p className="font-display font-bold">Respuesta de tu coach</p>
                        <p className="whitespace-pre-line">{review.answer}</p>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  );
}

// Link card on the student home (S1).
export function ReviewLink() {
  return (
    <Link href="/app/revisiones" className="flex min-h-12 items-center justify-between gap-3 rounded-2xl bg-card px-4 py-3 shadow-card ring-1 ring-border">
      <span className="flex items-center gap-2.5">
        <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-secondary text-secondary-foreground">
          <VideoIcon aria-hidden="true" className="size-4.5" />
        </span>
        <span>
          <span className="block font-display font-bold">Revisión de técnica</span>
          <span className="block text-xs text-muted-foreground">Envía un video y recibe correcciones</span>
        </span>
      </span>
      <span aria-hidden="true">›</span>
    </Link>
  );
}
