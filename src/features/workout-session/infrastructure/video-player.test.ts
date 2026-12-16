import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { playerUrl } = await import("./video-player");

const BUNNY = { libraryId: "79941", tokenKey: null };

describe("playerUrl", () => {
  it("embeds Bunny in its own library or the configured one", () => {
    expect(playerUrl({ provider: "bunny", providerId: "g-1", libraryId: null, title: "" }, BUNNY)).toBe("https://player.mediadelivery.net/embed/79941/g-1?preload=false");
    expect(playerUrl({ provider: "bunny", providerId: "g-1", libraryId: "5", title: "" }, BUNNY)).toBe("https://player.mediadelivery.net/embed/5/g-1?preload=false");
  });

  it("embeds YouTube and Loom demos", () => {
    expect(playerUrl({ provider: "youtube", providerId: "abc", libraryId: null, title: "" }, BUNNY)).toBe("https://www.youtube-nocookie.com/embed/abc");
    expect(playerUrl({ provider: "loom", providerId: "xyz", libraryId: null, title: "" }, BUNNY)).toBe("https://www.loom.com/embed/xyz");
  });
});
