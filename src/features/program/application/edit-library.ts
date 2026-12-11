import {
  type LibraryCategoryInput,
  type LibraryItemInput,
  parseLibraryCategoryInput,
  parseLibraryItemInput,
  type RawLibraryItemInput,
} from "../domain/library";
import { type FieldProblem, reorder } from "../domain/program";
import { type DeleteResult, deleted, failure, type Failure, type MoveResult, type RawInput, saved, type SaveResult } from "./edit-program";
import { registerBunnyVideo, type VideoProblem } from "./edit-video";
import type { ContentRepository, VideoLibrary } from "./ports";

// CMS use cases for the video library and its categories (docs/technical-spec.md §4.1 `library_items`,
// `library_categories`, §7).

export type CreateLibraryItemResult =
  | { status: "saved"; id: string }
  | { status: "invalid"; errors: Partial<Record<keyof LibraryItemInput | "video", FieldProblem>> }
  | VideoProblem
  | Failure;

// An item needs a video: the one picked is read again from Bunny and registered, as attachVideo
// does, and only then is the item created. Field problems are reported before asking Bunny.
export async function createLibraryItem(
  repository: ContentRepository,
  library: VideoLibrary | null,
  raw: RawLibraryItemInput,
  guid: unknown,
): Promise<CreateLibraryItemResult> {
  const input = parseLibraryItemInput(raw);
  const missingVideo = typeof guid !== "string" || guid.trim() === "";
  if (!input.ok || missingVideo) {
    const errors = { ...(input.ok ? {} : input.errors), ...(missingVideo ? { video: "required" as const } : {}) };
    return { status: "invalid", errors };
  }
  const registered = await registerBunnyVideo(repository, library, guid);
  if (registered.status !== "ok") return registered;
  const outcome = await repository.createLibraryItem(input.value, registered.videoId);
  return outcome.status === "ok" ? { status: "saved", id: outcome.value } : failure(outcome);
}

// Saves the fields; the video changes only through the picker.
export async function updateLibraryItem(
  repository: ContentRepository,
  raw: RawLibraryItemInput,
  id: string,
): Promise<SaveResult<LibraryItemInput, never>> {
  const input = parseLibraryItemInput(raw);
  if (!input.ok) return { status: "invalid", errors: input.errors };
  const outcome = await repository.updateLibraryItem(id, input.value);
  return outcome.status === "ok" ? { status: "saved", id: outcome.value } : failure(outcome);
}

export async function deleteLibraryItem(repository: ContentRepository, id: string): Promise<DeleteResult> {
  return deleted(await repository.deleteLibraryItem(id));
}

// Drag-and-drop with the same rules as moveBlock: the row is found by id and `seenOrder` (the list
// the coach was looking at) must still match the stored order. Reads throw when storage fails; a
// move reports it like a failed write, so the screen shows a message instead of the error page.
async function move(
  readOrder: () => Promise<string[]>,
  write: (orderedIds: string[]) => ReturnType<ContentRepository["setLibraryOrder"]>,
  id: string,
  toIndex: number,
  seenOrder: readonly string[] | undefined,
  what: string,
): Promise<MoveResult> {
  let ids;
  try {
    ids = await readOrder();
  } catch (error) {
    console.error(`Could not read the library to move ${what}`, error);
    return { status: "unavailable" };
  }
  if (seenOrder && (seenOrder.length !== ids.length || seenOrder.some((seen, index) => seen !== ids[index]))) {
    return { status: "stale" };
  }
  const from = ids.indexOf(id);
  if (from === -1) return { status: "stale" };
  const order = reorder(ids, from, toIndex);
  if (!order) return { status: "invalid_move" };
  const outcome = await write(order.map((row) => row.id));
  if (outcome.status === "ok") return { status: "moved" };
  if (outcome.status === "stale") return { status: "stale" };
  return failure(outcome);
}

// Drag-and-drop inside one category: the item's place there is its link's position.
export async function moveLibraryItem(
  repository: ContentRepository,
  categoryId: string,
  itemId: string,
  toIndex: number,
  seenOrder?: readonly string[],
): Promise<MoveResult> {
  const readOrder = async () => {
    const placed = (await repository.listLibraryItems()).flatMap((item) => {
      const link = item.categories.find((category) => category.categoryId === categoryId);
      return link ? [{ id: item.id, position: link.position }] : [];
    });
    return placed.sort((a, b) => a.position - b.position).map((item) => item.id);
  };
  return move(readOrder, (ordered) => repository.setLibraryOrder(categoryId, ordered), itemId, toIndex, seenOrder, "an item");
}

// Drag-and-drop of a catalog exercise inside one category.
export async function moveLibraryExercise(
  repository: ContentRepository,
  categoryId: string,
  exerciseId: string,
  toIndex: number,
  seenOrder?: readonly string[],
): Promise<MoveResult> {
  const readOrder = async () =>
    (await repository.listLibraryExercises())
      .filter((link) => link.categoryId === categoryId)
      .sort((a, b) => a.position - b.position)
      .map((link) => link.exerciseId);
  return move(readOrder, (ordered) => repository.setLibraryExerciseOrder(categoryId, ordered), exerciseId, toIndex, seenOrder, "an exercise");
}

// Creates when `id` is missing, otherwise renames. Names are unique ignoring case.
export async function saveLibraryCategory(
  repository: ContentRepository,
  raw: RawInput<LibraryCategoryInput>,
  id?: string,
): Promise<SaveResult<LibraryCategoryInput, "name_taken">> {
  const input = parseLibraryCategoryInput(raw);
  if (!input.ok) return { status: "invalid", errors: input.errors };
  return saved(await repository.saveLibraryCategory(input.value, id), "name_taken");
}

// A category that videos or exercises still show in cannot be deleted (foreign key restrict).
export async function deleteLibraryCategory(repository: ContentRepository, id: string): Promise<DeleteResult> {
  return deleted(await repository.deleteLibraryCategory(id));
}

export async function moveLibraryCategory(
  repository: ContentRepository,
  categoryId: string,
  toIndex: number,
  seenOrder?: readonly string[],
): Promise<MoveResult> {
  const readOrder = async () => (await repository.listLibraryCategories()).sort((a, b) => a.position - b.position).map((category) => category.id);
  return move(readOrder, (ordered) => repository.setLibraryCategoryOrder(ordered), categoryId, toIndex, seenOrder, "a category");
}
