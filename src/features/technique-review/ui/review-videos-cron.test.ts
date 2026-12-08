import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { handleReviewVideoRetention } = await import("./review-videos-cron");

const request = (authorization?: string) =>
  new Request("http://localhost/api/cron/review-videos", { headers: authorization ? { authorization } : {} });

describe("handleReviewVideoRetention", () => {
  it("never opens without CRON_SECRET, and refuses a wrong secret", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const run = vi.fn(async () => ({ deleted: 0, failed: 0 }));
    expect((await handleReviewVideoRetention(request("Bearer x"), { cronSecret: undefined, run })).status).toBe(500);
    expect((await handleReviewVideoRetention(request("Bearer wrong"), { cronSecret: "s3cret", run })).status).toBe(401);
    expect((await handleReviewVideoRetention(request(), { cronSecret: "s3cret", run })).status).toBe(401);
    expect(run).not.toHaveBeenCalled();
  });

  it("purges with the right secret and reports the counts", async () => {
    const run = vi.fn(async () => ({ deleted: 3, failed: 0 }));
    const response = await handleReviewVideoRetention(request("Bearer s3cret"), { cronSecret: "s3cret", run });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ deleted: 3, failed: 0 });
  });

  it("answers 500 when a video could not be deleted or the purge failed, so the task shows it", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const partial = await handleReviewVideoRetention(request("Bearer s3cret"), { cronSecret: "s3cret", run: vi.fn(async () => ({ deleted: 1, failed: 1 })) });
    expect(partial.status).toBe(500);
    expect(await partial.json()).toEqual({ deleted: 1, failed: 1 });
    const broken = await handleReviewVideoRetention(request("Bearer s3cret"), { cronSecret: "s3cret", run: vi.fn(async () => { throw new Error("db"); }) });
    expect(broken.status).toBe(500);
  });
});
