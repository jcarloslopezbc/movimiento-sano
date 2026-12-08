import "server-only";

// Cover image of a Bunny Stream video: https://<library CDN hostname>/<guid>/<thumbnailFileName>
// (https://bunny.net/docs/api-reference/stream/manage-videos/get-video-play-data). Without the
// hostname (BUNNY_STREAM_CDN_HOSTNAME, Bunny → Stream → library → API) there is no thumbnail.
// Assumes the library's CDN token authentication is off: thumbnails are not signed.

const DEFAULT_FILE = "thumbnail.jpg";
const HOSTNAME = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i;

export type ThumbnailSource = { provider: "bunny" | "youtube" | "loom"; providerId: string; thumbnailFileName: string | null };

export function readBunnyCdnHostname(env: Record<string, string | undefined> = process.env): string | null {
  const raw = env.BUNNY_STREAM_CDN_HOSTNAME?.trim().replace(/^https:\/\//i, "").replace(/\/+$/, "");
  return raw && HOSTNAME.test(raw) ? raw.toLowerCase() : null;
}

export function thumbnailUrl(video: ThumbnailSource, cdnHostname: string | null): string | null {
  if (video.provider !== "bunny" || !cdnHostname) return null;
  const file = video.thumbnailFileName || DEFAULT_FILE;
  return `https://${cdnHostname}/${encodeURIComponent(video.providerId)}/${encodeURIComponent(file)}`;
}
