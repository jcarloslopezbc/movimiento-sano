import { describe, expect, it, vi } from "vitest";

import { attachVideo, detachVideo, searchVideos } from "./edit-video";
import { fakeLibrary, fakeRepository, GUID, ready } from "./fake-repository.test-support";
import type { WriteOutcome } from "./ports";

const day = { kind: "day", templateId: "t1", dayId: "d1" } as const;
const exercise = { kind: "exercise", exerciseId: "e1" } as const;

describe("searchVideos", () => {
  it("lists a page of the library", async () => {
    const library = fakeLibrary();
    expect(await searchVideos(library, " pierna ", "2")).toEqual({ status: "ok", videos: [ready], page: 2, hasMore: false });
    expect(library.search).toHaveBeenCalledWith("pierna", 2);
  });

  it("says when the library is not configured", async () => {
    expect(await searchVideos(null, "", "1")).toEqual({ status: "not_configured" });
  });

  it("reports Bunny failures as unavailable", async () => {
    const library = fakeLibrary({ search: vi.fn(async () => ({ status: "unavailable" as const })) });
    expect(await searchVideos(library, "", "1")).toEqual({ status: "unavailable" });
  });
});

describe("attachVideo", () => {
  it("registers the video read again from Bunny and links it to a day", async () => {
    const repository = fakeRepository({ registerVideo: vi.fn(async () => ({ status: "ok", value: "v1" }) as WriteOutcome<string>) });
    const library = fakeLibrary();
    expect(await attachVideo(repository, library, day, GUID)).toEqual({ status: "attached" });
    expect(library.get).toHaveBeenCalledWith(GUID);
    expect(repository.registerVideo).toHaveBeenCalledWith({
      providerId: GUID,
      libraryId: "79941",
      title: "Pierna día 1",
      durationSeconds: 330,
      thumbnailFileName: "thumbnail_a1.jpg",
    });
    expect(repository.setDayVideo).toHaveBeenCalledWith("t1", "d1", "v1");
  });

  it("links it as an exercise demo", async () => {
    const repository = fakeRepository({ registerVideo: vi.fn(async () => ({ status: "ok", value: "v1" }) as WriteOutcome<string>) });
    expect(await attachVideo(repository, fakeLibrary(), exercise, GUID)).toEqual({ status: "attached" });
    expect(repository.setExerciseVideo).toHaveBeenCalledWith("e1", "v1");
  });

  it("changes the video of a library item", async () => {
    const repository = fakeRepository({ registerVideo: vi.fn(async () => ({ status: "ok", value: "v1" }) as WriteOutcome<string>) });
    expect(await attachVideo(repository, fakeLibrary(), { kind: "library", itemId: "l1" }, GUID)).toEqual({ status: "attached" });
    expect(repository.setLibraryItemVideo).toHaveBeenCalledWith("l1", "v1");
  });

  // odd/tasks/e14-wix-parity.md S2.
  it("links it as a program's welcome video and unlinks it", async () => {
    const repository = fakeRepository({ registerVideo: vi.fn(async () => ({ status: "ok", value: "v1" }) as WriteOutcome<string>) });
    expect(await attachVideo(repository, fakeLibrary(), { kind: "program", programId: "p1" }, GUID)).toEqual({ status: "attached" });
    expect(repository.setProgramWelcomeVideo).toHaveBeenCalledWith("p1", "v1");
    expect(await detachVideo(repository, { kind: "program", programId: "p1" })).toEqual({ status: "detached" });
    expect(repository.setProgramWelcomeVideo).toHaveBeenCalledWith("p1", null);
  });

  it("refuses an id that is not a Bunny guid without asking Bunny", async () => {
    const library = fakeLibrary();
    expect(await attachVideo(fakeRepository(), library, day, "../x")).toEqual({ status: "video_not_found" });
    expect(library.get).not.toHaveBeenCalled();
  });

  it("refuses a video Bunny does not have, or one still processing", async () => {
    const missing = fakeLibrary({ get: vi.fn(async () => ({ status: "not_found" as const })) });
    expect(await attachVideo(fakeRepository(), missing, day, GUID)).toEqual({ status: "video_not_found" });
    const processing = fakeLibrary({ get: vi.fn(async () => ({ status: "ok" as const, video: { ...ready, ready: false } })) });
    const repository = fakeRepository();
    expect(await attachVideo(repository, processing, day, GUID)).toEqual({ status: "not_ready" });
    expect(repository.registerVideo).not.toHaveBeenCalled();
  });

  it("says when the library is not configured or Bunny fails", async () => {
    expect(await attachVideo(fakeRepository(), null, day, GUID)).toEqual({ status: "not_configured" });
    const down = fakeLibrary({ get: vi.fn(async () => ({ status: "unavailable" as const })) });
    expect(await attachVideo(fakeRepository(), down, day, GUID)).toEqual({ status: "unavailable" });
  });

  it("reports a day deleted meanwhile", async () => {
    const repository = fakeRepository({ setDayVideo: vi.fn(async () => ({ status: "not_found" }) as WriteOutcome<string>) });
    expect(await attachVideo(repository, fakeLibrary(), day, GUID)).toEqual({ status: "not_found" });
  });
});

describe("detachVideo", () => {
  it("unlinks the video of a day or an exercise", async () => {
    const repository = fakeRepository();
    expect(await detachVideo(repository, day)).toEqual({ status: "detached" });
    expect(repository.setDayVideo).toHaveBeenCalledWith("t1", "d1", null);
    expect(await detachVideo(repository, exercise)).toEqual({ status: "detached" });
    expect(repository.setExerciseVideo).toHaveBeenCalledWith("e1", null);
  });
});
