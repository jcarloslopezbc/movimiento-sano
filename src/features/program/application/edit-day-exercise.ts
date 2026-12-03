import { type DayExerciseInput, parseDayExerciseInput } from "../domain/day-exercise";
import { reorder } from "../domain/program";
import { type DeleteResult, deleted, failure, type MoveResult, type RawInput, type SaveResult } from "./edit-program";
import type { ContentRepository } from "./ports";

// CMS use cases for the exercises of a routine day (docs/technical-spec.md §4.1 `day_exercises`, §7).

// Saves an exercise under its day, only when the day belongs to the routine the screen shows.
export async function saveDayExercise(
  repository: ContentRepository,
  templateId: string,
  dayId: string,
  raw: RawInput<DayExerciseInput>,
  id?: string,
): Promise<SaveResult<DayExerciseInput, never>> {
  const input = parseDayExerciseInput(raw);
  if (!input.ok) return { status: "invalid", errors: input.errors };
  let template;
  try {
    template = await repository.getTemplate(templateId);
  } catch (error) {
    console.error("Could not read the routine to save a day exercise", error);
    return { status: "unavailable" };
  }
  if (!template?.days.some((day) => day.id === dayId)) return { status: "not_found" };
  const outcome = await repository.saveDayExercise(dayId, input.value, id);
  return outcome.status === "ok" ? { status: "saved", id: outcome.value } : failure(outcome);
}

export async function deleteDayExercise(repository: ContentRepository, dayId: string, id: string): Promise<DeleteResult> {
  return deleted(await repository.deleteDayExercise(dayId, id));
}

// Drag-and-drop inside one day, with the same rules as moveBlock: the exercise is found by id and
// `seenOrder` (the list the coach was looking at) must still match the stored order.
export async function moveDayExercise(
  repository: ContentRepository,
  dayId: string,
  itemId: string,
  toIndex: number,
  seenOrder?: readonly string[],
): Promise<MoveResult> {
  let rows;
  try {
    rows = await repository.listDayExercises(dayId);
  } catch (error) {
    console.error("Could not read the day to move an exercise", error);
    return { status: "unavailable" };
  }
  const ids = rows.map((row) => row.id);
  if (seenOrder && (seenOrder.length !== ids.length || seenOrder.some((id, index) => id !== ids[index]))) {
    return { status: "stale" };
  }
  const from = ids.indexOf(itemId);
  if (from === -1) return { status: "stale" };
  const order = reorder(ids, from, toIndex);
  if (!order) return { status: "invalid_move" };
  const outcome = await repository.setDayExerciseOrder(
    dayId,
    order.map((item) => item.id),
  );
  if (outcome.status === "ok") return { status: "moved" };
  if (outcome.status === "stale") return { status: "stale" };
  return failure(outcome);
}
