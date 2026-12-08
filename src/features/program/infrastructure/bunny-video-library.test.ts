import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { createBunnyVideoLibrary, readBunnyEnv } = await import("./bunny-video-library");

const GUID = "eb1c4f77-0cda-46be-b47d-1118ad7c2ffe";
const env = { apiKey: "secret-key", libraryId: "79941", apiUrl: "https://video.bunnycdn.com" };
const bunnyVideo = { guid: GUID, title: "Pierna día 1", length: 330, status: 4, thumbnailFileName: "thumbnail_a1.jpg" };

function fakeFetch(status: number, body: unknown) {
  return vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () =>
    new Response(typeof body === "string" ? body : JSON.stringify(body), { status }),
  );
}

afterEach(() => vi.restoreAllMocks());

describe("readBunnyEnv", () => {
  it("is not configured without an API key", () => {
    expect(readBunnyEnv({})).toBeNull();
    expect(readBunnyEnv({ BUNNY_STREAM_API_KEY: "  " })).toBeNull();
  });

  it("uses the library 79941 and the Bunny API unless told otherwise", () => {
    expect(readBunnyEnv({ BUNNY_STREAM_API_KEY: "k" })).toEqual({
      apiKey: "k",
      libraryId: "79941",
      apiUrl: "https://video.bunnycdn.com",
    });
    expect(
      readBunnyEnv({ BUNNY_STREAM_API_KEY: "k", BUNNY_STREAM_LIBRARY_ID: "12", BUNNY_STREAM_API_URL: "http://127.0.0.1:3101/" }),
    ).toEqual({ apiKey: "k", libraryId: "12", apiUrl: "http://127.0.0.1:3101" });
  });
});

describe("search", () => {
  it("asks Bunny for a page with the key in the AccessKey header", async () => {
    const fetch = fakeFetch(200, { totalItems: 45, currentPage: 2, itemsPerPage: 20, items: [bunnyVideo, { ...bunnyVideo, status: 3, length: 0 }] });
    const result = await createBunnyVideoLibrary(env, fetch).search("pierna día", 2);
    const [url, init] = fetch.mock.calls[0]!;
    expect(String(url)).toBe("https://video.bunnycdn.com/library/79941/videos?page=2&itemsPerPage=20&search=pierna+d%C3%ADa&orderBy=date");
    expect(new Headers(init?.headers).get("AccessKey")).toBe("secret-key");
    expect(result).toEqual({
      status: "ok",
      videos: [
        { guid: GUID, title: "Pierna día 1", durationSeconds: 330, ready: true, thumbnailFileName: "thumbnail_a1.jpg" },
        { guid: GUID, title: "Pierna día 1", durationSeconds: 0, ready: false, thumbnailFileName: "thumbnail_a1.jpg" },
      ],
      hasMore: true,
    });
  });

  it("has no more pages on the last one", async () => {
    const fetch = fakeFetch(200, { totalItems: 21, currentPage: 2, itemsPerPage: 20, items: [bunnyVideo] });
    expect(await createBunnyVideoLibrary(env, fetch).search("", 2)).toMatchObject({ hasMore: false });
  });

  it.each([
    ["a rejected key", fakeFetch(401, "Unauthorized")],
    ["a server error", fakeFetch(500, "boom")],
    ["an unexpected body", fakeFetch(200, { items: "nope" })],
    ["a network error", vi.fn(async () => Promise.reject(new TypeError("fetch failed")))],
  ])("reports %s as unavailable without logging the key", async (_case, fetch) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await createBunnyVideoLibrary(env, fetch).search("", 1)).toEqual({ status: "unavailable" });
    expect(JSON.stringify(log.mock.calls)).not.toContain("secret-key");
  });
});

describe("get", () => {
  it("reads one video by guid", async () => {
    const fetch = fakeFetch(200, bunnyVideo);
    expect(await createBunnyVideoLibrary(env, fetch).get(GUID)).toEqual({
      status: "ok",
      video: { guid: GUID, title: "Pierna día 1", durationSeconds: 330, ready: true, thumbnailFileName: "thumbnail_a1.jpg" },
    });
    expect(String(fetch.mock.calls[0]![0])).toBe(`https://video.bunnycdn.com/library/79941/videos/${GUID}`);
  });

  it.each([["a path", "../x.jpg"], ["a backslash", "a\\b.jpg"], ["a too long name", `${"a".repeat(200)}.jpg`]])(
    "reads %s as no thumbnail file name, so linking still works",
    async (_case, name) => {
      const fetch = fakeFetch(200, { ...bunnyVideo, thumbnailFileName: name });
      expect(await createBunnyVideoLibrary(env, fetch).get(GUID)).toMatchObject({ status: "ok", video: { thumbnailFileName: null } });
    },
  );

  it("reads a missing thumbnail file name as none", async () => {
    const fetch = fakeFetch(200, { ...bunnyVideo, thumbnailFileName: null });
    expect(await createBunnyVideoLibrary(env, fetch).get(GUID)).toMatchObject({ status: "ok", video: { thumbnailFileName: null } });
  });

  it("reports a video Bunny does not have as not_found", async () => {
    expect(await createBunnyVideoLibrary(env, fakeFetch(404, "Not found")).get(GUID)).toEqual({ status: "not_found" });
  });
});
