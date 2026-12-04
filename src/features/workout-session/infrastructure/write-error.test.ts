import { describe, expect, it } from "vitest";

import { RefusedWriteError } from "../application/ports";
import { writeError } from "./write-error";

describe("writeError", () => {
  it("marks integrity and permission errors as refused for good", () => {
    expect(writeError("the set", { message: "duplicate key", code: "23505" })).toBeInstanceOf(RefusedWriteError);
    expect(writeError("the set", { message: "foreign key", code: "23503" })).toBeInstanceOf(RefusedWriteError);
    expect(writeError("the set", { message: "row-level security", code: "42501" })).toBeInstanceOf(RefusedWriteError);
  });

  it("leaves any other failure retryable", () => {
    expect(writeError("the set", { message: "fetch failed", code: "" })).not.toBeInstanceOf(RefusedWriteError);
    expect(writeError("the set", { message: "timeout", code: "57014" })).not.toBeInstanceOf(RefusedWriteError);
    expect(writeError("the set", { message: "no code" })).not.toBeInstanceOf(RefusedWriteError);
  });
});
