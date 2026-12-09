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
};

export type ReviewBadge = { label: string; tone: "default" | "muted" | "success" | "warning" };

const BADGES: Record<ReviewStatus, ReviewBadge> = {
  awaiting_upload: { label: "Falta tu video", tone: "default" },
  submitted: { label: "En revisión", tone: "muted" },
  answered: { label: "Respondida", tone: "success" },
};

export function reviewBadge(review: StudentReview): ReviewBadge {
  return BADGES[review.status];
}

const DATE = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", year: "numeric", timeZone: "America/Mexico_City" });

// "8 dic 2026" in Mexico City time.
export function formatReviewDate(iso: string): string {
  return DATE.format(new Date(iso)).replace(/\./g, "").replace(/ de /g, " ");
}
