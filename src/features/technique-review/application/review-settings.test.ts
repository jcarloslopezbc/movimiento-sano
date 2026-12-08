import { describe, expect, it, vi } from "vitest";

import type { ReviewSettings } from "../domain/review-settings";
import type { ReviewSettingsWriter } from "./ports";
import { saveReviewSettings } from "./review-settings";

function fakeWriter(result: "ok" | "failed" = "ok") {
  const write = vi.fn<(settings: ReviewSettings) => Promise<"ok" | "failed">>(async () => result);
  const writer: ReviewSettingsWriter = { write };
  return { writer, write };
}

describe("saveReviewSettings", () => {
  it("stores the parsed price and whether the review is on sale", async () => {
    const { writer, write } = fakeWriter();
    const result = await saveReviewSettings(writer, { price: "$450", isActive: true });
    expect(result).toEqual({ status: "saved", settings: { priceMxn: 450, isActive: true } });
    expect(write).toHaveBeenCalledWith({ priceMxn: 450, isActive: true });
  });

  it("refuses an invalid price and saves nothing", async () => {
    const { writer, write } = fakeWriter();
    expect(await saveReviewSettings(writer, { price: "5", isActive: true })).toEqual({ status: "invalid" });
    expect(write).not.toHaveBeenCalled();
  });

  it("reports a failed write", async () => {
    const { writer } = fakeWriter("failed");
    expect(await saveReviewSettings(writer, { price: "350", isActive: false })).toEqual({ status: "unavailable" });
  });
});
