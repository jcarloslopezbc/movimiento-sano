import { type ExerciseInput, parseExerciseInput } from "../domain/exercise";
import { categoryIdList } from "../domain/library";
import { type DeleteResult, deleted, failure, type Failure, type RawInput, type SaveResult } from "./edit-program";
import type { ContentRepository } from "./ports";

// CMS use cases for the exercise catalog (docs/technical-spec.md §4.1, §7).

// No unique column in exercises: an unexpected conflict is reported as unavailable.
export async function saveExercise(
  repository: ContentRepository,
  raw: RawInput<ExerciseInput>,
  id?: string,
): Promise<SaveResult<ExerciseInput, never>> {
  const input = parseExerciseInput(raw);
  if (!input.ok) return { status: "invalid", errors: input.errors };
  const outcome = await repository.saveExercise(input.value, id);
  return outcome.status === "ok" ? { status: "saved", id: outcome.value } : failure(outcome);
}

// An exercise that routine days use cannot be deleted (day_exercises restrict it).
export async function deleteExercise(repository: ContentRepository, id: string): Promise<DeleteResult> {
  return deleted(await repository.deleteExercise(id));
}

// The library categories an exercise shows in (none is fine); it appears there only while it has a
// demo video. The form's ids are checked as uuids and repeats kept once.
export async function setExerciseLibraryCategories(
  repository: ContentRepository,
  exerciseId: string,
  categoryIds: readonly string[],
): Promise<{ status: "saved" } | { status: "invalid" } | Failure> {
  const ids = categoryIdList(categoryIds, false);
  if ("problem" in ids) return { status: "invalid" };
  const outcome = await repository.setExerciseLibraryCategories(exerciseId, ids.value);
  return outcome.status === "ok" ? { status: "saved" } : failure(outcome);
}
