import { Badge } from "@/shared/ui/primitives/badge";
import { Card, CardContent } from "@/shared/ui/primitives/card";

import { formatReviewDate, formatReviewDeadline, isOverdue } from "../domain/review";
import { ReviewAnswerForm } from "./review-answer-form";
import type { InboxItem, ReviewInbox } from "./review-inbox-data";
import { ReviewPlayer } from "./review-player";

function ReviewHeader({ review }: { review: InboxItem }) {
  return (
    <div className="flex flex-col gap-0.5">
      <p className="font-display font-bold">{review.exercise}</p>
      <p className="text-sm text-muted-foreground">
        {review.studentEmail} · enviada el {formatReviewDate(review.submittedAt)}
      </p>
    </div>
  );
}

// Inbox of /admin/revisiones (odd/tasks/e15-technique-review.md S4-S6): waiting reviews, closest
// deadline first; a late one stays here until answered.
export function ReviewInboxView({ inbox }: { inbox: ReviewInbox }) {
  return (
    <>
      <Card>
        <CardContent className="flex flex-col gap-4">
          <h2 className="text-xl">Por responder</h2>
          {inbox.pending.length === 0 ? (
            <p className="text-muted-foreground">No hay revisiones pendientes.</p>
          ) : (
            <ul className="flex flex-col divide-y divide-border">
              {inbox.pending.map((review) => {
                const late = isOverdue(review, inbox.now);
                return (
                  <li key={review.id} className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0">
                    <div className="flex items-start justify-between gap-3">
                      <ReviewHeader review={review} />
                      <Badge variant={late ? "warning" : "muted"}>{late ? "Vencida" : "A tiempo"}</Badge>
                    </div>
                    <p className="text-sm">Responder a más tardar el {formatReviewDeadline(review.dueAt)}.</p>
                    {review.note ? <p className="whitespace-pre-line rounded-xl bg-muted px-4 py-3 text-sm">{review.note}</p> : null}
                    {review.videoUrl ? (
                      <ReviewPlayer url={review.videoUrl} title={`Video de ${review.studentEmail}: ${review.exercise}`} />
                    ) : (
                      <p className="text-sm text-muted-foreground">El video no está disponible.</p>
                    )}
                    <ReviewAnswerForm reviewId={review.id} exercise={review.exercise} />
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardContent className="flex flex-col gap-4">
          <h2 className="text-xl">Respondidas</h2>
          {inbox.answered.length === 0 ? (
            <p className="text-muted-foreground">Aún no hay revisiones respondidas.</p>
          ) : (
            <ul className="flex flex-col divide-y divide-border">
              {inbox.answered.map((review) => (
                <li key={review.id} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
                  <ReviewHeader review={review} />
                  <p className="whitespace-pre-line text-sm">{review.answer}</p>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  );
}
