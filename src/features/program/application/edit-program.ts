import {
  parseBlockInput,
  parseProgramInput,
  parseWeekInput,
  reorder,
  type BlockInput,
  type FieldProblem,
  type ProgramInput,
  type WeekInput,
} from "../domain/program";
import type { ContentRepository, WriteOutcome } from "./ports";

// CMS use cases for programs, blocks and weeks (docs/technical-spec.md §7). They validate the
// form input, call storage and turn its outcome into what the screen shows.

export type Failure = { status: "forbidden" } | { status: "not_found" } | { status: "unavailable" };

export type SaveResult<T, Taken extends string> =
  | { status: "saved"; id: string }
  | { status: "invalid"; errors: Partial<Record<keyof T, FieldProblem>> }
  | { status: Taken }
  | Failure;

export function failure(outcome: WriteOutcome<unknown>): Failure {
  if (outcome.status === "forbidden" || outcome.status === "not_found") return { status: outcome.status };
  return { status: "unavailable" };
}

export function saved<Taken extends string>(outcome: WriteOutcome<string>, taken: Taken): SaveResult<never, Taken> {
  if (outcome.status === "ok") return { status: "saved", id: outcome.value };
  if (outcome.status === "conflict") return { status: taken };
  return failure(outcome);
}

export type RawInput<T> = Partial<Record<keyof T, string | boolean | null | undefined>>;

export async function saveProgram(
  repository: ContentRepository,
  raw: RawInput<ProgramInput>,
  id?: string,
): Promise<SaveResult<ProgramInput, "slug_taken">> {
  const input = parseProgramInput(raw);
  if (!input.ok) return { status: "invalid", errors: input.errors };
  return saved(await repository.saveProgram(input.value, id), "slug_taken");
}

export async function saveBlock(
  repository: ContentRepository,
  programId: string,
  raw: RawInput<BlockInput>,
  id?: string,
): Promise<SaveResult<BlockInput, "position_taken">> {
  const input = parseBlockInput(raw);
  if (!input.ok) return { status: "invalid", errors: input.errors };
  return saved(await repository.saveBlock(programId, input.value, id), "position_taken");
}

export async function saveWeek(
  repository: ContentRepository,
  blockId: string,
  raw: RawInput<WeekInput>,
  id?: string,
): Promise<SaveResult<WeekInput, "position_taken">> {
  // The block's program sets how many weeks it has; the database checks it again.
  const weeksPerBlock = await repository.getWeeksPerBlockOfBlock(blockId);
  if (weeksPerBlock === null) return { status: "not_found" };
  const input = parseWeekInput(raw, weeksPerBlock);
  if (!input.ok) return { status: "invalid", errors: input.errors };
  return saved(await repository.saveWeek(blockId, input.value, id), "position_taken");
}

export type DeleteResult = { status: "deleted" } | { status: "in_use" } | Failure;

export function deleted(outcome: WriteOutcome): DeleteResult {
  if (outcome.status === "ok") return { status: "deleted" };
  if (outcome.status === "in_use") return { status: "in_use" };
  return failure(outcome);
}

// A program that students are enrolled in cannot be deleted (enrollments keep their history).
export async function deleteProgram(repository: ContentRepository, id: string): Promise<DeleteResult> {
  return deleted(await repository.deleteProgram(id));
}

export async function deleteBlock(repository: ContentRepository, id: string): Promise<DeleteResult> {
  return deleted(await repository.deleteBlock(id));
}

export async function deleteWeek(repository: ContentRepository, id: string): Promise<DeleteResult> {
  return deleted(await repository.deleteWeek(id));
}

export type MoveResult = { status: "moved" } | { status: "invalid_move" } | { status: "stale" } | Failure;

// Drag-and-drop: puts the named block at the target index of the stored order. The block is found
// by id; `seenOrder` (the list the coach was looking at) must still match the stored order, so a
// move made on a list someone else reordered is refused as stale instead of landing elsewhere.
export async function moveBlock(
  repository: ContentRepository,
  programId: string,
  blockId: string,
  toIndex: number,
  seenOrder?: readonly string[],
): Promise<MoveResult> {
  // Reads throw when storage fails; a move reports it like a failed write, so the screen shows a
  // message instead of the error page.
  let outline;
  try {
    outline = await repository.getProgramOutline(programId);
  } catch (error) {
    console.error("Could not read the program to move a block", error);
    return { status: "unavailable" };
  }
  if (!outline) return { status: "not_found" };
  const ids = outline.blocks.map((block) => block.id);
  if (seenOrder && (seenOrder.length !== ids.length || seenOrder.some((id, index) => id !== ids[index]))) {
    return { status: "stale" };
  }
  const from = ids.indexOf(blockId);
  if (from === -1) return { status: "stale" };
  const order = reorder(ids, from, toIndex);
  if (!order) return { status: "invalid_move" };
  const outcome = await repository.setBlockOrder(
    programId,
    order.map((item) => item.id),
  );
  if (outcome.status === "ok") return { status: "moved" };
  if (outcome.status === "stale") return { status: "stale" };
  return failure(outcome);
}
