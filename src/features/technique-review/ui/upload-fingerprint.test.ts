import { describe, expect, it } from "vitest";

import { uploadFingerprint } from "./upload-fingerprint";

const FILE = { name: "sentadilla.mp4", type: "video/mp4", size: 1024, lastModified: 1 };

describe("uploadFingerprint", () => {
  it("differs for the same file sent to another video, so an earlier upload is never resumed there", () => {
    expect(uploadFingerprint(FILE, "video-a")).not.toBe(uploadFingerprint(FILE, "video-b"));
  });

  it("is stable for the same file and video, so an interrupted upload resumes", () => {
    expect(uploadFingerprint(FILE, "video-a")).toBe(uploadFingerprint({ ...FILE }, "video-a"));
  });
});
