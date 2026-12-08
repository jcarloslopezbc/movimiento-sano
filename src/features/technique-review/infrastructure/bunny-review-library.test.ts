import { createHash } from "node:crypto";

import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { createBunnyReviewLibrary, readBunnyReviewEnv } = await import("./bunny-review-library");

const env = {
  apiKey: "review-key",
  libraryId: "888",
  apiUrl: "https://video.bunnycdn.com",
  tusUrl: "https://video.bunnycdn.com/tusupload",
  embedTokenKey: "embed-key",
};

function fakeFetch(status: number, body: unknown) {
  return vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => new Response(JSON.stringify(body), { status }));
}

afterEach(() => vi.restoreAllMocks());

describe("readBunnyReviewEnv", () => {
  it("needs the review library id and its own API key", () => {
    expect(readBunnyReviewEnv({})).toBeNull();
    expect(readBunnyReviewEnv({ BUNNY_REVIEW_LIBRARY_ID: "888" })).toBeNull();
    expect(readBunnyReviewEnv({ BUNNY_REVIEW_LIBRARY_ID: "888", BUNNY_REVIEW_API_KEY: "k" })).toEqual({
      apiKey: "k",
      libraryId: "888",
      apiUrl: "https://video.bunnycdn.com",
      tusUrl: "https://video.bunnycdn.com/tusupload",
      embedTokenKey: null,
    });
  });

  it("reads the API and upload URLs and the embed token key", () => {
    expect(
      readBunnyReviewEnv({
        BUNNY_REVIEW_LIBRARY_ID: "888",
        BUNNY_REVIEW_API_KEY: "k",
        BUNNY_STREAM_API_URL: "http://127.0.0.1:3101/",
        BUNNY_REVIEW_TUS_URL: "http://127.0.0.1:3101/tusupload",
        BUNNY_REVIEW_EMBED_TOKEN_KEY: "t",
      }),
    ).toEqual({ apiKey: "k", libraryId: "888", apiUrl: "http://127.0.0.1:3101", tusUrl: "http://127.0.0.1:3101/tusupload", embedTokenKey: "t" });
  });
});

describe("createBunnyReviewLibrary", () => {
  it("creates a video in the review library with its API key", async () => {
    const fetchImpl = fakeFetch(200, { guid: "v-1" });
    const library = createBunnyReviewLibrary(env, fetchImpl);
    expect(await library.createVideo("Revisión r1")).toEqual({ videoId: "v-1", libraryId: "888" });
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe("https://video.bunnycdn.com/library/888/videos");
    expect(init.method).toBe("POST");
    expect(init.body).toBe(JSON.stringify({ title: "Revisión r1" }));
    expect((init.headers as Record<string, string>).AccessKey).toBe("review-key");
  });

  it("throws when the video cannot be created", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(createBunnyReviewLibrary(env, fakeFetch(500, {})).createVideo("x")).rejects.toThrow();
  });

  it("signs an upload permission for one video, valid for 2 hours, without exposing the API key", () => {
    const now = new Date("2026-12-07T16:00:00Z");
    const permission = createBunnyReviewLibrary(env, fakeFetch(200, {})).uploadPermission("v-1", now);
    const expiresAt = now.getTime() / 1000 + 2 * 60 * 60;
    expect(permission).toEqual({
      endpoint: "https://video.bunnycdn.com/tusupload",
      libraryId: "888",
      videoId: "v-1",
      expiresAt,
      signature: createHash("sha256").update(`888review-key${expiresAt}v-1`).digest("hex"),
    });
    expect(JSON.stringify(permission)).not.toContain("review-key");
  });

  it("maps Bunny's status to whether the video arrived", async () => {
    const cases: Array<[number, unknown, string]> = [
      [404, {}, "missing"],
      [200, { guid: "v-1", status: 0 }, "pending"],
      [200, { guid: "v-1", status: 1 }, "uploaded"],
      [200, { guid: "v-1", status: 4 }, "uploaded"],
      [200, { guid: "v-1", status: 5 }, "failed"],
      [200, { guid: "v-1", status: 6 }, "failed"],
    ];
    for (const [status, body, expected] of cases) {
      expect(await createBunnyReviewLibrary(env, fakeFetch(status, body)).videoState("v-1")).toBe(expected);
    }
  });

  it("deletes a video from the review library, and treats one already gone as deleted", async () => {
    const fetchImpl = fakeFetch(200, { success: true });
    expect(await createBunnyReviewLibrary(env, fetchImpl).deleteVideo("v-1")).toBe("deleted");
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe("https://video.bunnycdn.com/library/888/videos/v-1");
    expect(init.method).toBe("DELETE");
    expect(await createBunnyReviewLibrary(env, fakeFetch(404, {})).deleteVideo("v-1")).toBe("missing");
    await expect(createBunnyReviewLibrary(env, fakeFetch(500, {})).deleteVideo("v-1")).rejects.toThrow();
  });
});

