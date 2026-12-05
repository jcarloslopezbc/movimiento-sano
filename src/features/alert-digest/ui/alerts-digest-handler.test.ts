import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { handleAlertsDigest } = await import("./alerts-digest-handler");

const claim = {
  previous: "2026-12-03T13:30:00.000Z",
  claimed: "2026-12-04T13:30:00.000Z",
  alerts: [
    { id: "a1", kind: "pain_reported" as const, student: "Ana", payload: {}, created_at: "2026-12-04T05:00:00.000Z" },
    { id: "a2", kind: "inactive" as const, student: "Bea", payload: { days: 12 }, created_at: "2026-12-04T13:00:00.000Z" },
  ],
  recipients: ["coach@example.com", "admin@example.com"],
};

function setup(overrides: { claim?: typeof claim | null; sendError?: Error } = {}) {
  const emptyClaim = { previous: null, claimed: null, alerts: [], recipients: [] };
  const repository = {
    claim: vi.fn(async () => (overrides.claim === undefined ? claim : (overrides.claim ?? emptyClaim))),
    release: vi.fn(async () => undefined),
  };
  const mailer = {
    send: vi.fn(async () => {
      if (overrides.sendError) throw overrides.sendError;
    }),
  };
  return { repository, mailer, deps: { repository, mailer } };
}

const call = (secret: string | undefined, header?: string, deps = setup().deps) =>
  handleAlertsDigest(new Request("http://app.test/api/cron/alerts-digest", { headers: header === undefined ? {} : { authorization: header } }), {
    resolve: () => deps,
    cronSecret: secret,
  });

describe("handleAlertsDigest", () => {
  it("refuses everything when CRON_SECRET is not set", async () => {
    for (const secret of [undefined, "", "  "]) {
      const s = setup();
      const response = await call(secret, "Bearer ", s.deps);
      expect(response.status).toBe(500);
      expect(s.repository.claim).not.toHaveBeenCalled();
      expect(s.mailer.send).not.toHaveBeenCalled();
    }
  });

  it("answers 401 without the header or with a wrong secret, and touches nothing", async () => {
    for (const header of [undefined, "Bearer wrong", "wrong-secret", "Bearer secret-extra", "Basic secret"]) {
      const s = setup();
      const response = await call("secret", header, s.deps);
      expect(response.status).toBe(401);
      expect(s.repository.claim).not.toHaveBeenCalled();
      expect(s.mailer.send).not.toHaveBeenCalled();
    }
  });

  it("answers 500 without claiming anything when the collaborators cannot be built", async () => {
    const response = await handleAlertsDigest(new Request("http://app.test/x", { headers: { authorization: "Bearer secret" } }), {
      cronSecret: "secret",
      resolve: () => {
        throw new Error("RESEND_API_KEY is not set");
      },
    });
    expect(response.status).toBe(500);
  });

  it("sends one digest with the new alerts to all the staff and answers the counts", async () => {
    const s = setup();
    const response = await call("secret", "Bearer secret", s.deps);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ alerts: 2, recipients: 2, sent: true });
    expect(s.repository.claim).toHaveBeenCalledTimes(1);
    expect(s.mailer.send).toHaveBeenCalledTimes(1);
    expect(s.mailer.send).toHaveBeenCalledWith({
      to: ["coach@example.com", "admin@example.com"],
      alerts: claim.alerts,
      digestKey: "2026-12-04T13:30:00.000Z",
    });
    expect(s.repository.release).not.toHaveBeenCalled();
  });

  it("sends no email and still answers 200 when there are no new alerts", async () => {
    const s = setup({ claim: null });
    const response = await call("secret", "Bearer secret", s.deps);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ alerts: 0, recipients: 0, sent: false });
    expect(s.mailer.send).not.toHaveBeenCalled();
    expect(s.repository.release).not.toHaveBeenCalled();
  });

  it("gives the window back and answers 500 when the email fails, so the next run retries it", async () => {
    const s = setup({ sendError: new Error("resend down") });
    const response = await call("secret", "Bearer secret", s.deps);
    expect(response.status).toBe(500);
    expect(s.repository.release).toHaveBeenCalledWith({ previous: claim.previous, claimed: claim.claimed });
  });

  it("gives the window back and sends nothing when there are alerts but no staff email", async () => {
    const s = setup({ claim: { ...claim, recipients: [] } });
    const response = await call("secret", "Bearer secret", s.deps);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ alerts: 2, recipients: 0, sent: false });
    expect(s.mailer.send).not.toHaveBeenCalled();
    expect(s.repository.release).toHaveBeenCalledTimes(1);
  });
});
