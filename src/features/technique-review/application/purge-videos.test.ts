import { describe, expect, it, vi } from "vitest";

import type { ExpiredVideoRepository, ReviewVideoStore } from "./ports";
import { purgeExpiredVideos } from "./purge-videos";

const EXPIRED = [
  { reviewId: "r1", videoId: "v1", libraryId: "888" },
  { reviewId: "r2", videoId: "v2", libraryId: "888" },
];

function fakes(deleteVideo: ReviewVideoStore["deleteVideo"] = vi.fn(async () => "deleted" as const)) {
  const repository: ExpiredVideoRepository = { expired: vi.fn(async () => EXPIRED), markDeleted: vi.fn(async () => {}) };
  const videos = { libraryId: "888", deleteVideo } as unknown as ReviewVideoStore;
  return { repository, videos };
}

describe("purgeExpiredVideos", () => {
  it("deletes every expired video from the library and marks its review", async () => {
    const deps = fakes();
    expect(await purgeExpiredVideos(deps)).toEqual({ deleted: 2, failed: 0 });
    expect(deps.videos.deleteVideo).toHaveBeenCalledWith("v1");
    expect(deps.videos.deleteVideo).toHaveBeenCalledWith("v2");
    expect(deps.repository.markDeleted).toHaveBeenCalledWith("r1");
    expect(deps.repository.markDeleted).toHaveBeenCalledWith("r2");
  });

  it("marks a video the library no longer has", async () => {
    const deps = fakes(vi.fn(async () => "missing" as const));
    expect(await purgeExpiredVideos(deps)).toEqual({ deleted: 2, failed: 0 });
    expect(deps.repository.markDeleted).toHaveBeenCalledTimes(2);
  });

  it("keeps going when one delete fails, and leaves that review unmarked for the next run", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const deps = fakes(vi.fn(async (id: string) => {
      if (id === "v1") throw new Error("bunny down");
      return "deleted" as const;
    }));
    expect(await purgeExpiredVideos(deps)).toEqual({ deleted: 1, failed: 1 });
    expect(deps.repository.markDeleted).toHaveBeenCalledTimes(1);
    expect(deps.repository.markDeleted).toHaveBeenCalledWith("r2");
  });

  it("never marks a video that lives in another library than the configured one", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const deps = fakes();
    vi.mocked(deps.repository.expired).mockResolvedValue([{ reviewId: "r9", videoId: "v9", libraryId: "777" }]);
    expect(await purgeExpiredVideos(deps)).toEqual({ deleted: 0, failed: 1 });
    expect(deps.videos.deleteVideo).not.toHaveBeenCalled();
    expect(deps.repository.markDeleted).not.toHaveBeenCalled();
  });
});
