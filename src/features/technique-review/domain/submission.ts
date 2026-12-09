// What the student sends with her video (odd/tasks/e15-technique-review.md S4). Pure, no I/O.

export type Submission = { exercise: string; note: string | null };

// Largest file the upload form accepts (assumption, L9).
export const MAX_VIDEO_BYTES = 500 * 1024 * 1024;

const MAX_EXERCISE = 200;
const MAX_NOTE = 1000;

export function parseSubmission(raw: { exercise: string; note: string }):
  | { ok: true; value: Submission }
  | { ok: false; errors: { exercise?: "invalid"; note?: "invalid" } } {
  const exercise = raw.exercise.trim();
  const note = raw.note.trim();
  const errors: { exercise?: "invalid"; note?: "invalid" } = {};
  if (exercise.length === 0 || exercise.length > MAX_EXERCISE) errors.exercise = "invalid";
  if (note.length > MAX_NOTE) errors.note = "invalid";
  if (errors.exercise || errors.note) return { ok: false, errors };
  return { ok: true, value: { exercise, note: note || null } };
}
