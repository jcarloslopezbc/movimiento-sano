import { describe, expect, it, vi } from "vitest";

import type { OwnReview, ReviewUploadRepository, ReviewVideoStore } from "./ports";
import { prepareReviewUpload, submitReview } from "./upload-review";

const NOW = new Date("2026-12-07T16:00:00Z");
const WAITING: OwnReview = { id: "r1", status: "awaiting_upload", videoId: null };
const PERMISSION = { endpoint: "https://video.bunnycdn.com/tusupload", libraryId: "888", videoId: "v1", expiresAt: 1, signature: "sig" };

function fakes(review: OwnReview | null = WAITING, overrides: Partial<ReviewUploadRepository & ReviewVideoStore> = {}) {
  const repository: ReviewUploadRepository = {
    getOwn: vi.fn(async () => review),
    attachVideo: vi.fn(async () => true),
    replaceVideo: vi.fn(async () => true),
    submit: vi.fn(async () => true),
    ...overrides,
  };
  const videos: ReviewVideoStore = {
    libraryId: "888",
    createVideo: vi.fn(async () => ({ videoId: "v1", libraryId: "888" })),
    uploadPermission: vi.fn(() => PERMISSION),
    videoState: vi.fn(async () => "uploaded" as const),
    deleteVideo: vi.fn(async () => "deleted" as const),
    ...overrides,
  };
  return { repository, videos };
}

describe("prepareReviewUpload", () => {
  it("creates the video once in the review library and returns a permission for it", async () => {
    const deps = fakes();
    expect(await prepareReviewUpload(deps, { userId: "u1", reviewId: "r1", now: NOW })).toEqual({ status: "ready", permission: PERMISSION });
    expect(deps.videos.createVideo).toHaveBeenCalledWith("Revisión r1");
    expect(deps.repository.attachVideo).toHaveBeenCalledWith("r1", { videoId: "v1", libraryId: "888" });
    expect(deps.videos.uploadPermission).toHaveBeenCalledWith("v1", NOW);
  });

  it("reuses the video already attached, so a retried upload does not create another", async () => {
    const deps = fakes({ ...WAITING, videoId: "v0" });
    await prepareReviewUpload(deps, { userId: "u1", reviewId: "r1", now: NOW });
    expect(deps.videos.createVideo).not.toHaveBeenCalled();
    expect(deps.videos.uploadPermission).toHaveBeenCalledWith("v0", NOW);
  });

  it("gives a review a new video when the library reports the attached one failed or gone", async () => {
    for (const state of ["failed", "missing"] as const) {
      const deps = fakes({ ...WAITING, videoId: "v0" }, { videoState: vi.fn(async () => state) });
      expect(await prepareReviewUpload(deps, { userId: "u1", reviewId: "r1", now: NOW })).toEqual({ status: "ready", permission: PERMISSION });
      expect(deps.repository.replaceVideo).toHaveBeenCalledWith("r1", "v0", { videoId: "v1", libraryId: "888" });
      expect(deps.videos.uploadPermission).toHaveBeenCalledWith("v1", NOW);
    }
  });

  it("never replaces a video of a review that is not hers", async () => {
    const deps = fakes(null, { videoState: vi.fn(async () => "failed" as const) });
    expect(await prepareReviewUpload(deps, { userId: "u1", reviewId: "r1", now: NOW })).toEqual({ status: "not_found" });
    expect(deps.repository.replaceVideo).not.toHaveBeenCalled();
    expect(deps.videos.createVideo).not.toHaveBeenCalled();
  });

  it("keeps an attached video that is still waiting for its bytes", async () => {
    const deps = fakes({ ...WAITING, videoId: "v0" }, { videoState: vi.fn(async () => "pending" as const) });
    await prepareReviewUpload(deps, { userId: "u1", reviewId: "r1", now: NOW });
    expect(deps.videos.createVideo).not.toHaveBeenCalled();
    expect(deps.repository.replaceVideo).not.toHaveBeenCalled();
  });

  it("reuses the video another request attached first", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const getOwn = vi.fn().mockResolvedValueOnce(WAITING).mockResolvedValueOnce({ ...WAITING, videoId: "v-winner" });
    const deps = fakes(WAITING, { getOwn, attachVideo: vi.fn(async () => false) });
    await prepareReviewUpload(deps, { userId: "u1", reviewId: "r1", now: NOW });
    expect(deps.videos.uploadPermission).toHaveBeenCalledWith("v-winner", NOW);
  });

  it("refuses a visitor, a review that is not hers, and a review already sent", async () => {
    expect(await prepareReviewUpload(fakes(), { userId: null, reviewId: "r1", now: NOW })).toEqual({ status: "unauthenticated" });
    expect(await prepareReviewUpload(fakes(null), { userId: "u1", reviewId: "r1", now: NOW })).toEqual({ status: "not_found" });
    const sent = fakes({ ...WAITING, status: "submitted", videoId: "v0" });
    expect(await prepareReviewUpload(sent, { userId: "u1", reviewId: "r1", now: NOW })).toEqual({ status: "already_submitted" });
    expect(sent.videos.uploadPermission).not.toHaveBeenCalled();
  });

  it("reports the library being unavailable", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const deps = fakes(WAITING, { createVideo: vi.fn(async () => { throw new Error("bunny down"); }) });
    expect(await prepareReviewUpload(deps, { userId: "u1", reviewId: "r1", now: NOW })).toEqual({ status: "unavailable" });
  });
});

describe("submitReview", () => {
  const input = { userId: "u1", reviewId: "r1", exercise: " Sentadilla ", note: "", now: NOW };

  it("sends an uploaded review with its deadline 3 business days later", async () => {
    const deps = fakes({ ...WAITING, videoId: "v1" });
    const dueAt = new Date("2026-12-10T16:00:00Z");
    expect(await submitReview(deps, input)).toEqual({ status: "submitted", dueAt: dueAt.toISOString() });
    expect(deps.videos.videoState).toHaveBeenCalledWith("v1");
    expect(deps.repository.submit).toHaveBeenCalledWith("r1", { exercise: "Sentadilla", note: null, submittedAt: NOW, dueAt });
  });

  it("refuses while the video has not arrived, or when its upload failed", async () => {
    for (const state of ["pending", "missing", "failed"] as const) {
      const deps = fakes({ ...WAITING, videoId: "v1" }, { videoState: vi.fn(async () => state) });
      expect(await submitReview(deps, input)).toEqual({ status: state === "failed" ? "upload_failed" : "not_uploaded" });
      expect(deps.repository.submit).not.toHaveBeenCalled();
    }
    expect(await submitReview(fakes(WAITING), input)).toEqual({ status: "not_uploaded" });
  });

  it("refuses an invalid exercise before touching anything", async () => {
    const deps = fakes({ ...WAITING, videoId: "v1" });
    expect(await submitReview(deps, { ...input, exercise: " " })).toEqual({ status: "invalid", errors: { exercise: "invalid" } });
    expect(deps.videos.videoState).not.toHaveBeenCalled();
  });

  it("refuses a visitor, a review that is not hers, and a review already sent", async () => {
    expect(await submitReview(fakes(), { ...input, userId: null })).toEqual({ status: "unauthenticated" });
    expect(await submitReview(fakes(null), input)).toEqual({ status: "not_found" });
    expect(await submitReview(fakes({ id: "r1", status: "answered", videoId: "v1" }), input)).toEqual({ status: "already_submitted" });
    const raced = fakes({ ...WAITING, videoId: "v1" }, { submit: vi.fn(async () => false) });
    expect(await submitReview(raced, input)).toEqual({ status: "already_submitted" });
  });
});
