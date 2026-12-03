import { type LibraryCategory, type LibraryItemInput, parseLibraryItemInput } from "../domain/library";
import { type FieldProblem, reorder } from "../domain/program";
import { type DeleteResult, deleted, failure, type Failure, type MoveResult, type RawInput, type SaveResult } from "./edit-program";
import { registerBunnyVideo, type VideoProblem } from "./edit-video";
import type { ContentRepository, VideoLibrary } from "./ports";

// CMS use cases for the video library (docs/technical-spec.md §4.1 `library_items`, §7).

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
  raw: RawInput<LibraryItemInput>,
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
  raw: RawInput<LibraryItemInput>,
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

// Drag-and-drop inside one category, with the same rules as moveBlock: the item is found by id
// and `seenOrder` (the list the coach was looking at) must still match the stored order.
export async function moveLibraryItem(
  repository: ContentRepository,
  category: LibraryCategory,
  itemId: string,
  toIndex: number,
  seenOrder?: readonly string[],
): Promise<MoveResult> {
  // Reads throw when storage fails; a move reports it like a failed write, so the screen shows a
  // message instead of the error page.
  let items;
  try {
    items = await repository.listLibraryItems();
  } catch (error) {
    console.error("Could not read the library to move an item", error);
    return { status: "unavailable" };
  }
  const ids = items.filter((item) => item.category === category).map((item) => item.id);
  if (seenOrder && (seenOrder.length !== ids.length || seenOrder.some((id, index) => id !== ids[index]))) {
    return { status: "stale" };
  }
  const from = ids.indexOf(itemId);
  if (from === -1) return { status: "stale" };
  const order = reorder(ids, from, toIndex);
  if (!order) return { status: "invalid_move" };
  const outcome = await repository.setLibraryOrder(
    category,
    order.map((item) => item.id),
  );
  if (outcome.status === "ok") return { status: "moved" };
  if (outcome.status === "stale") return { status: "stale" };
  return failure(outcome);
}
