import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { readBunnyCdnHostname, thumbnailUrl } = await import("./bunny-thumbnail");

const GUID = "32d140e2-0000-4000-8000-000000000001";
const video = { provider: "bunny" as const, providerId: GUID, thumbnailFileName: "thumbnail_a1.jpg" };

describe("thumbnailUrl", () => {
  it("serves a Bunny video's own thumbnail from the library CDN", () => {
    expect(thumbnailUrl(video, "vz-abc123-456.b-cdn.net")).toBe(`https://vz-abc123-456.b-cdn.net/${GUID}/thumbnail_a1.jpg`);
  });

  it("falls back to Bunny's default file name when none was stored", () => {
    expect(thumbnailUrl({ ...video, thumbnailFileName: null }, "vz-abc123-456.b-cdn.net")).toBe(`https://vz-abc123-456.b-cdn.net/${GUID}/thumbnail.jpg`);
  });

  it("has no thumbnail without a CDN hostname or for other providers", () => {
    expect(thumbnailUrl(video, null)).toBeNull();
    expect(thumbnailUrl({ ...video, provider: "youtube" }, "vz-abc123-456.b-cdn.net")).toBeNull();
  });

  it("escapes the path parts", () => {
    expect(thumbnailUrl({ ...video, thumbnailFileName: "a b?.jpg" }, "vz-abc123-456.b-cdn.net")).toBe(`https://vz-abc123-456.b-cdn.net/${GUID}/a%20b%3F.jpg`);
  });
});

describe("readBunnyCdnHostname", () => {
  it("accepts a bare hostname, also pasted with https:// or a trailing slash", () => {
    expect(readBunnyCdnHostname({ BUNNY_STREAM_CDN_HOSTNAME: " vz-abc123-456.b-cdn.net " })).toBe("vz-abc123-456.b-cdn.net");
    expect(readBunnyCdnHostname({ BUNNY_STREAM_CDN_HOSTNAME: "https://vz-abc123-456.b-cdn.net/" })).toBe("vz-abc123-456.b-cdn.net");
  });

  it("ignores a missing or malformed value", () => {
    expect(readBunnyCdnHostname({})).toBeNull();
    expect(readBunnyCdnHostname({ BUNNY_STREAM_CDN_HOSTNAME: "" })).toBeNull();
    expect(readBunnyCdnHostname({ BUNNY_STREAM_CDN_HOSTNAME: "evil.com/x?y" })).toBeNull();
    expect(readBunnyCdnHostname({ BUNNY_STREAM_CDN_HOSTNAME: "user@evil.com" })).toBeNull();
  });
});
