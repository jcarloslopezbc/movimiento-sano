import "server-only";

import { createHash } from "node:crypto";

// Bunny Stream embeds (spec §5.5; https://bunny.net/docs/stream-embed-token-authentication):
// token = SHA256 hex of the library's token authentication key + video id + expiry (UNIX seconds).
// Signed on the server only after the RLS-checked read; the key never reaches the browser. While
// no key is configured (token authentication off in Bunny) the URL goes unsigned.

export type BunnyEmbedEnv = { libraryId: string; tokenKey: string | null };

const EMBED_BASE = "https://player.mediadelivery.net/embed";
const TTL_SECONDS = 4 * 3600;
const DEFAULT_LIBRARY_ID = "79941";

export function readBunnyEmbedEnv(env: Record<string, string | undefined> = process.env): BunnyEmbedEnv {
  const key = env.BUNNY_STREAM_EMBED_TOKEN_KEY?.trim();
  return { libraryId: env.BUNNY_STREAM_LIBRARY_ID?.trim() || DEFAULT_LIBRARY_ID, tokenKey: key || null };
}

export function embedUrl(config: BunnyEmbedEnv, videoGuid: string, now: Date = new Date(), libraryId?: string | null): string {
  const url = `${EMBED_BASE}/${encodeURIComponent(libraryId || config.libraryId)}/${encodeURIComponent(videoGuid)}`;
  // Player option: download nothing until she presses play (a page shows several videos; with
  // preloading each one fetched 1080p segments and Bunny's metrics on load).
  const player = "preload=false";
  if (!config.tokenKey) return `${url}?${player}`;
  const expires = Math.floor(now.getTime() / 1000) + TTL_SECONDS;
  const token = createHash("sha256").update(`${config.tokenKey}${videoGuid}${expires}`).digest("hex");
  return `${url}?token=${token}&expires=${expires}&${player}`;
}
