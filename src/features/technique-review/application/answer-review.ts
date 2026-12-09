import { parseAnswer } from "../domain/review";
import type { ReviewAnswerMailer, ReviewAnswerRepository } from "./ports";

export type AnswerReviewResult =
  | { status: "answered"; emailed: boolean }
  | { status: "invalid" }
  | { status: "not_submitted" }
  | { status: "unavailable" };

// The coach answers a submitted review in writing (odd/tasks/e15-technique-review.md S1, S8), then
// the student is emailed that it is ready. A failed email never undoes the answer: she also sees it
// in the app.
export async function answerReview(
  deps: { repository: ReviewAnswerRepository; mailer: ReviewAnswerMailer | null },
  input: { reviewId: string; answer: string },
): Promise<AnswerReviewResult> {
  const answer = parseAnswer(input.answer);
  if (!answer.ok) return { status: "invalid" };
  try {
    if ((await deps.repository.answer(input.reviewId, answer.value)) === "not_submitted") return { status: "not_submitted" };
  } catch (error) {
    console.error(`Could not store the answer of review ${input.reviewId}`, error);
    return { status: "unavailable" };
  }
  if (!deps.mailer) return { status: "answered", emailed: false };
  try {
    const recipient = await deps.repository.recipient(input.reviewId);
    if (!recipient) return { status: "answered", emailed: false };
    await deps.mailer.sendAnswerReady({ to: recipient.email, reviewId: input.reviewId, exercise: recipient.exercise });
    return { status: "answered", emailed: true };
  } catch (error) {
    console.error(`Could not email the answer of review ${input.reviewId}`, error);
    return { status: "answered", emailed: false };
  }
}
