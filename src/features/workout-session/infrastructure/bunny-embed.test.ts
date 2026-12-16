import { createHash } from "node:crypto";

import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { embedUrl, readBunnyEmbedEnv } = await import("./bunny-embed");

const GUID = "32d140e2-0000-4000-8000-000000000001";

describe("embedUrl", () => {
  it("signs with SHA256 hex of key + video id + expiry in seconds (Bunny embed token authentication)", () => {
    const url = new URL(embedUrl({ libraryId: "79941", tokenKey: "secret-key" }, GUID, new Date("2026-12-04T12:00:00Z")));
    const expires = Math.floor(Date.parse("2026-12-04T12:00:00Z") / 1000) + 4 * 3600;
    expect(url.origin + url.pathname).toBe(`https://player.mediadelivery.net/embed/79941/${GUID}`);
    expect(url.searchParams.get("expires")).toBe(String(expires));
    expect(url.searchParams.get("token")).toBe(createHash("sha256").update(`secret-key${GUID}${expires}`).digest("hex"));
    expect(url.searchParams.get("preload")).toBe("false");
  });

  it("is unsigned while no token key is configured", () => {
    expect(embedUrl({ libraryId: "79941", tokenKey: null }, GUID, new Date())).toBe(`https://player.mediadelivery.net/embed/79941/${GUID}?preload=false`);
  });

  it("does not preload the video: the player downloads nothing until she presses play", () => {
    const url = new URL(embedUrl({ libraryId: "79941", tokenKey: null }, GUID, new Date()));
    expect(url.searchParams.get("preload")).toBe("false");
  });
});

describe("readBunnyEmbedEnv", () => {
  it("reads the library id (default 79941) and the optional token key", () => {
    expect(readBunnyEmbedEnv({})).toEqual({ libraryId: "79941", tokenKey: null });
    expect(readBunnyEmbedEnv({ BUNNY_STREAM_LIBRARY_ID: "1", BUNNY_STREAM_EMBED_TOKEN_KEY: " k " })).toEqual({ libraryId: "1", tokenKey: "k" });
  });
});
