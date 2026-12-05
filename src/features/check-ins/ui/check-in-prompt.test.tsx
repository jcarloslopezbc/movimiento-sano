import { beforeEach, describe, expect, it, vi } from "vitest";

// next/navigation's redirect throws to stop rendering; unstable_rethrow lets those through.
class Redirect extends Error {}
vi.mock("next/navigation", () => ({
  unstable_rethrow: (error: unknown) => {
    if (error instanceof Redirect) throw error;
  },
}));
vi.mock("next/server", () => ({ connection: async () => {} }));

const loadCheckIn = vi.fn();
vi.mock("./check-in-data", () => ({ loadCheckIn: () => loadCheckIn() }));

const { CheckInPrompt } = await import("./check-in-prompt");

describe("CheckInPrompt", () => {
  beforeEach(() => {
    loadCheckIn.mockReset();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("shows the prompt when her week asks for a check-in", async () => {
    loadCheckIn.mockResolvedValue({ status: "ready", prompt: true, scopes: ["week"] });
    expect(await CheckInPrompt()).not.toBeNull();
  });

  it("hides itself instead of breaking the Today screen when its data cannot be read", async () => {
    loadCheckIn.mockRejectedValue(new Error("Could not read the library"));
    expect(await CheckInPrompt()).toBeNull();
    expect(console.error).toHaveBeenCalled();
  });

  it("still lets a redirect to sign in through", async () => {
    loadCheckIn.mockRejectedValue(new Redirect("/login"));
    await expect(CheckInPrompt()).rejects.toBeInstanceOf(Redirect);
  });
});
