import { BUNNY_GUID_PATTERN, type LibraryVideo, parseVideoSearch } from "../domain/video";
import { failure, type Failure } from "./edit-program";
import type { ContentRepository, VideoLibrary } from "./ports";

// The Bunny video picker of the CMS (docs/technical-spec.md §7): list the library, link a video
// to a workout day, an exercise demo or a library item, unlink it (a library item always keeps one). `library` is null when the server has no
// Bunny API key.

export type VideoTarget =
  | { kind: "day"; templateId: string; dayId: string }
  | { kind: "exercise"; exerciseId: string }
  | { kind: "library"; itemId: string }
  // A program's welcome video (odd/tasks/e14-wix-parity.md S2).
  | { kind: "program"; programId: string };
// `library_items.video_id` is required: a library item's video can be changed, never removed.
export type DetachTarget = Exclude<VideoTarget, { kind: "library" }>;

export type SearchResult =
  | { status: "ok"; videos: LibraryVideo[]; page: number; hasMore: boolean }
  | { status: "not_configured" }
  | { status: "unavailable" };

// Why a picked video cannot be used.
export type VideoProblem = { status: "not_configured" } | { status: "video_not_found" } | { status: "not_ready" };

export type AttachResult = { status: "attached" } | VideoProblem | Failure;

export type DetachResult = { status: "detached" } | Failure;

export async function searchVideos(library: VideoLibrary | null, rawQuery: unknown, rawPage: unknown): Promise<SearchResult> {
  if (!library) return { status: "not_configured" };
  const { query, page } = parseVideoSearch(rawQuery, rawPage);
  const result = await library.search(query, page);
  if (result.status !== "ok") return result;
  return { status: "ok", videos: result.videos, page, hasMore: result.hasMore };
}

function link(repository: ContentRepository, target: VideoTarget, videoId: string) {
  if (target.kind === "day") return repository.setDayVideo(target.templateId, target.dayId, videoId);
  if (target.kind === "exercise") return repository.setExerciseVideo(target.exerciseId, videoId);
  if (target.kind === "program") return repository.setProgramWelcomeVideo(target.programId, videoId);
  return repository.setLibraryItemVideo(target.itemId, videoId);
}

function unlink(repository: ContentRepository, target: DetachTarget) {
  if (target.kind === "day") return repository.setDayVideo(target.templateId, target.dayId, null);
  if (target.kind === "program") return repository.setProgramWelcomeVideo(target.programId, null);
  return repository.setExerciseVideo(target.exerciseId, null);
}

// The video is read again from Bunny by its guid (never trusted from the browser): it must exist
// and be finished. Its title and length are stored in `videos`; returns the `videos` row id.
export async function registerBunnyVideo(
  repository: ContentRepository,
  library: VideoLibrary | null,
  guid: unknown,
): Promise<{ status: "ok"; videoId: string } | VideoProblem | Failure> {
  if (!library) return { status: "not_configured" };
  if (typeof guid !== "string" || !BUNNY_GUID_PATTERN.test(guid)) return { status: "video_not_found" };
  const read = await library.get(guid);
  if (read.status === "not_found") return { status: "video_not_found" };
  if (read.status !== "ok") return { status: "unavailable" };
  if (!read.video.ready) return { status: "not_ready" };
  const registered = await repository.registerVideo({
    providerId: read.video.guid,
    libraryId: library.libraryId,
    title: read.video.title,
    durationSeconds: read.video.durationSeconds,
    thumbnailFileName: read.video.thumbnailFileName,
  });
  return registered.status === "ok" ? { status: "ok", videoId: registered.value } : failure(registered);
}

export async function attachVideo(
  repository: ContentRepository,
  library: VideoLibrary | null,
  target: VideoTarget,
  guid: unknown,
): Promise<AttachResult> {
  const registered = await registerBunnyVideo(repository, library, guid);
  if (registered.status !== "ok") return registered;
  const linked = await link(repository, target, registered.videoId);
  return linked.status === "ok" ? { status: "attached" } : failure(linked);
}

export async function detachVideo(repository: ContentRepository, target: DetachTarget): Promise<DetachResult> {
  const unlinked = await unlink(repository, target);
  return unlinked.status === "ok" ? { status: "detached" } : failure(unlinked);
}
