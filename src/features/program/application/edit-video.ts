import { BUNNY_GUID_PATTERN, type LibraryVideo, parseVideoSearch } from "../domain/video";
import { failure, type Failure } from "./edit-program";
import type { ContentRepository, VideoLibrary } from "./ports";

// The Bunny video picker of the CMS (docs/technical-spec.md §7): list the library, link a video
// to a workout day or an exercise demo, unlink it. `library` is null when the server has no
// Bunny API key.

export type VideoTarget = { kind: "day"; templateId: string; dayId: string } | { kind: "exercise"; exerciseId: string };

export type SearchResult =
  | { status: "ok"; videos: LibraryVideo[]; page: number; hasMore: boolean }
  | { status: "not_configured" }
  | { status: "unavailable" };

export type AttachResult =
  | { status: "attached" }
  | { status: "not_configured" }
  | { status: "video_not_found" }
  | { status: "not_ready" }
  | Failure;

export type DetachResult = { status: "detached" } | Failure;

export async function searchVideos(library: VideoLibrary | null, rawQuery: unknown, rawPage: unknown): Promise<SearchResult> {
  if (!library) return { status: "not_configured" };
  const { query, page } = parseVideoSearch(rawQuery, rawPage);
  const result = await library.search(query, page);
  if (result.status !== "ok") return result;
  return { status: "ok", videos: result.videos, page, hasMore: result.hasMore };
}

function link(repository: ContentRepository, target: VideoTarget, videoId: string | null) {
  return target.kind === "day"
    ? repository.setDayVideo(target.templateId, target.dayId, videoId)
    : repository.setExerciseVideo(target.exerciseId, videoId);
}

// The video is read again from Bunny by its guid (never trusted from the browser): it must exist
// and be finished. Its title and length are stored in `videos`.
export async function attachVideo(
  repository: ContentRepository,
  library: VideoLibrary | null,
  target: VideoTarget,
  guid: unknown,
): Promise<AttachResult> {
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
  });
  if (registered.status !== "ok") return failure(registered);
  const linked = await link(repository, target, registered.value);
  return linked.status === "ok" ? { status: "attached" } : failure(linked);
}

export async function detachVideo(repository: ContentRepository, target: VideoTarget): Promise<DetachResult> {
  const unlinked = await link(repository, target, null);
  return unlinked.status === "ok" ? { status: "detached" } : failure(unlinked);
}
