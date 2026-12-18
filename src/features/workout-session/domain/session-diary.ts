// Post-session diary (odd/tasks/e14-wix-parity.md S3), after the coach's "bitácora": how she felt,
// what she has to improve and the effort of the whole session (RPE 1-10, whole numbers).

export type SessionDiary = { feeling: string | null; toImprove: string | null; rpe: number | null };
// The diary of a completed session, with the session it belongs to.
export type SessionDiaryRecord = SessionDiary & { sessionId: string };

export const DIARY_TEXT_MAX = 1000;

function text(raw: unknown): string | null | undefined {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== "string") return undefined;
  const value = raw.trim();
  if (value.length > DIARY_TEXT_MAX) return undefined;
  return value === "" ? null : value;
}

function rpe(raw: unknown): number | null | undefined {
  if (raw === null || raw === undefined || raw === "") return null;
  const value = Number(raw);
  return Number.isInteger(value) && value >= 1 && value <= 10 ? value : undefined;
}

// The diary she typed, or null when it is invalid or empty.
export function parseDiary(input: { feeling: unknown; toImprove: unknown; rpe: unknown }): SessionDiary | null {
  const diary = { feeling: text(input.feeling), toImprove: text(input.toImprove), rpe: rpe(input.rpe) };
  if (diary.feeling === undefined || diary.toImprove === undefined || diary.rpe === undefined) return null;
  return isDiaryFilled(diary as SessionDiary) ? (diary as SessionDiary) : null;
}

// She wrote something in it: any answer or the session RPE.
export function isDiaryFilled(diary: SessionDiary): boolean {
  return diary.feeling !== null || diary.toImprove !== null || diary.rpe !== null;
}
