// One paid technique review as its owner sees it (odd/tasks/e15-technique-review.md). Pure, no I/O.

export type ReviewStatus = "awaiting_upload" | "submitted" | "answered";

export type StudentReview = {
  id: string;
  status: ReviewStatus;
  paidAt: string;
  exercise: string | null;
  submittedAt: string | null;
  // 3 business days after the upload (S5).
  dueAt: string | null;
  answer: string | null;
  answeredAt: string | null;
  // Her video in the private library; null before the upload or once deleted (S7).
  video: ReviewVideo | null;
};

export type ReviewVideo = { id: string; libraryId: string };

// A review in the coach's inbox (S4-S6).
export type InboxReview = {
  id: string;
  studentEmail: string;
  exercise: string;
  note: string | null;
  submittedAt: string;
  dueAt: string;
  answer: string | null;
  answeredAt: string | null;
  video: ReviewVideo | null;
};

// Past its deadline and still unanswered: first in the inbox, marked late.
export function isOverdue(review: { dueAt: string; answeredAt: string | null }, now: Date): boolean {
  return review.answeredAt === null && new Date(review.dueAt).getTime() <= now.getTime();
}

// What she sees: "in_process" once the deadline passed without an answer. The review stays owed;
// she is only told it is still in process (S6: "solo se le avisa que sigue en proceso").
export type ReviewStage = "awaiting_upload" | "in_review" | "in_process" | "answered";

export function reviewStage(review: Pick<StudentReview, "status" | "dueAt">, now: Date): ReviewStage {
  if (review.status === "awaiting_upload") return "awaiting_upload";
  if (review.status === "answered") return "answered";
  return review.dueAt && new Date(review.dueAt).getTime() <= now.getTime() ? "in_process" : "in_review";
}

export type ReviewBadge = { label: string; tone: "default" | "muted" | "success" | "warning" };

const BADGES: Record<ReviewStage, ReviewBadge> = {
  awaiting_upload: { label: "Falta tu video", tone: "default" },
  in_review: { label: "En revisión", tone: "muted" },
  in_process: { label: "Sigue en proceso", tone: "warning" },
  answered: { label: "Respondida", tone: "success" },
};

export function reviewBadge(review: Pick<StudentReview, "status" | "dueAt">, now: Date): ReviewBadge {
  return BADGES[reviewStage(review, now)];
}

const DATE = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", year: "numeric", timeZone: "America/Mexico_City" });

// "8 dic 2026" in Mexico City time.
export function formatReviewDate(iso: string): string {
  return DATE.format(new Date(iso)).replace(/\./g, "").replace(/ de /g, " ");
}

const DATE_TIME = new Intl.DateTimeFormat("es-MX", {
  weekday: "long",
  day: "numeric",
  month: "long",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "America/Mexico_City",
});

// "jueves, 10 de diciembre, 10:00 a.m." in Mexico City time.
export function formatReviewDeadline(iso: string): string {
  return DATE_TIME.format(new Date(iso));
}

// The coach's answer, as stored (1-4000 characters after trimming).
export const MAX_ANSWER = 4000;

export function parseAnswer(raw: string): { ok: true; value: string } | { ok: false } {
  const value = raw.trim();
  return value.length > 0 && value.length <= MAX_ANSWER ? { ok: true, value } : { ok: false };
}
