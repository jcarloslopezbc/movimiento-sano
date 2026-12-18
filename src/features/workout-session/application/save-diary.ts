import { parseDiary, type SessionDiary } from "../domain/session-diary";
import { RefusedWriteError, type WorkoutRepository } from "./ports";

export type SaveDiaryResult = { status: "saved"; diary: SessionDiary } | { status: "invalid" } | { status: "refused" } | { status: "unavailable" };

// odd/tasks/e14-wix-parity.md S3: she writes the diary of her completed session (RLS: only her own).
export async function saveDiary(
  repository: Pick<WorkoutRepository, "saveDiary">,
  request: { sessionId: string; input: { feeling: unknown; toImprove: unknown; rpe: unknown } },
): Promise<SaveDiaryResult> {
  const diary = parseDiary(request.input);
  if (!diary) return { status: "invalid" };
  try {
    await repository.saveDiary(request.sessionId, diary);
    return { status: "saved", diary };
  } catch (error) {
    return error instanceof RefusedWriteError ? { status: "refused" } : { status: "unavailable" };
  }
}
