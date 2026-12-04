import "server-only";

import type { Video } from "../domain/workout";
import { type BunnyEmbedEnv, embedUrl } from "./bunny-embed";

// Player URL of a video the student may watch (read through RLS first). Bunny embeds are signed
// when a token key is configured; YouTube and Loom demos use their public embeds (spec §5.5).
export function playerUrl(video: Video, bunny: BunnyEmbedEnv, now: Date = new Date()): string {
  switch (video.provider) {
    case "bunny":
      return embedUrl(bunny, video.providerId, now, video.libraryId);
    case "youtube":
      return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(video.providerId)}`;
    case "loom":
      return `https://www.loom.com/embed/${encodeURIComponent(video.providerId)}`;
  }
}
