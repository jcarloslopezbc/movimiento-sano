import { describe, expect, it } from "vitest";

import type { AlertStatus } from "../domain/alerts";
import type { AlertRepository } from "./ports";
import { acknowledgeAlert, resolveAlert } from "./review-alert";

function fakeRepository(existing: Record<string, AlertStatus>) {
  const calls: string[] = [];
  const repository = {
    async acknowledge(id: string) {
      calls.push(`acknowledge:${id}`);
      const status = existing[id];
      return status ? { status: status === "open" ? ("acknowledged" as const) : status } : null;
    },
    async resolve(id: string, note: string) {
      calls.push(`resolve:${id}:${note}`);
      const status = existing[id];
      if (!status) return null;
      return status === "resolved" ? { status, note: "earlier note" } : { status: "resolved" as const, note };
    },
  } as unknown as AlertRepository;
  return { repository, calls };
}

describe("acknowledgeAlert", () => {
  it("marks an open alert as reviewed", async () => {
    const { repository, calls } = fakeRepository({ a1: "open" });
    expect(await acknowledgeAlert(repository, { role: "coach" }, "a1")).toEqual({ status: "ok" });
    expect(calls).toEqual(["acknowledge:a1"]);
  });

  it("never touches storage for a student", async () => {
    const { repository, calls } = fakeRepository({ a1: "open" });
    expect(await acknowledgeAlert(repository, { role: "student" }, "a1")).toEqual({ status: "forbidden" });
    expect(calls).toEqual([]);
  });

  it("reports an alert that does not exist", async () => {
    const { repository } = fakeRepository({});
    expect(await acknowledgeAlert(repository, { role: "admin" }, "missing")).toEqual({ status: "not_found" });
  });

  it("reports an alert that was already resolved", async () => {
    const { repository } = fakeRepository({ a1: "resolved" });
    expect(await acknowledgeAlert(repository, { role: "coach" }, "a1")).toEqual({ status: "already_resolved" });
  });
});

describe("resolveAlert", () => {
  it("resolves with the trimmed note", async () => {
    const { repository, calls } = fakeRepository({ a1: "acknowledged" });
    expect(await resolveAlert(repository, { role: "coach" }, "a1", "  Hablé con ella  ")).toEqual({ status: "ok" });
    expect(calls).toEqual(["resolve:a1:Hablé con ella"]);
  });

  it("needs a note and does not touch storage without one", async () => {
    const { repository, calls } = fakeRepository({ a1: "open" });
    expect(await resolveAlert(repository, { role: "coach" }, "a1", "   ")).toEqual({ status: "note_required" });
    expect(calls).toEqual([]);
  });

  it("limits the note to 2000 characters", async () => {
    const { repository, calls } = fakeRepository({ a1: "open" });
    expect(await resolveAlert(repository, { role: "coach" }, "a1", "x".repeat(2001))).toEqual({ status: "note_too_long" });
    expect(await resolveAlert(repository, { role: "coach" }, "a1", "x".repeat(2000))).toEqual({ status: "ok" });
    expect(calls).toHaveLength(1);
  });

  it("never touches storage for a student", async () => {
    const { repository, calls } = fakeRepository({ a1: "open" });
    expect(await resolveAlert(repository, { role: "student" }, "a1", "nota")).toEqual({ status: "forbidden" });
    expect(calls).toEqual([]);
  });

  it("reports missing and already resolved alerts", async () => {
    const { repository } = fakeRepository({ a1: "resolved" });
    expect(await resolveAlert(repository, { role: "coach" }, "nope", "nota")).toEqual({ status: "not_found" });
    expect(await resolveAlert(repository, { role: "coach" }, "a1", "nota")).toEqual({ status: "already_resolved" });
  });
});
