import { describe, expect, it, vi } from "vitest";

import { createSupabaseAlertDigestRepository } from "./supabase-alert-digest-repository";

const fake = (result: { data?: unknown; error?: { message: string } | null }) => {
  const rpc = vi.fn(async () => ({ data: result.data ?? null, error: result.error ?? null }));
  return { rpc, repository: createSupabaseAlertDigestRepository({ rpc } as never) };
};

describe("createSupabaseAlertDigestRepository", () => {
  it("claims through claim_alert_digest and returns the claim", async () => {
    const claim = { previous: null, claimed: "2026-12-04T13:30:00Z", alerts: [], recipients: ["a@b.c"] };
    const { rpc, repository } = fake({ data: claim });
    expect(await repository.claim()).toEqual(claim);
    expect(rpc).toHaveBeenCalledWith("claim_alert_digest");
  });

  it("throws on a database error or an unexpected shape", async () => {
    await expect(fake({ error: { message: "boom" } }).repository.claim()).rejects.toThrow(/boom/);
    await expect(fake({ data: { alerts: "x" } }).repository.claim()).rejects.toThrow(/unexpected shape/);
  });

  it("releases through release_alert_digest", async () => {
    const { rpc, repository } = fake({});
    await repository.release({ previous: null, claimed: "2026-12-04T13:30:00Z" });
    expect(rpc).toHaveBeenCalledWith("release_alert_digest", { previous: null, claimed: "2026-12-04T13:30:00Z" });
  });
});
