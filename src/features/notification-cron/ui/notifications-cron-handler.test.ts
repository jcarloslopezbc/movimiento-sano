import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { runNotificationSweep } = vi.hoisted(() => ({ runNotificationSweep: vi.fn() }));
vi.mock("../application/sweep", () => ({ runNotificationSweep }));

const { handleNotificationsCron } = await import("./notifications-cron-handler");

const SUMMARY = {
  dispatched: 1,
  retried: 0,
  dropped: 0,
  reminders: 2,
  alerts: 1,
  reviewsDue: 0,
  studentStarts: 0,
  studentWelcome: 0,
  studentMemberships: 1,
  studentTransfers: 0,
  studentWeeks: 2,
  studentWeeksPublished: 1,
  studentBlocks: 0,
  studentReviewUploads: 1,
  studentReviewAnswers: 2,
  broadcasts: 3,
  skipped: [],
  errors: [],
};

function setup() {
  const source = {
    pendingTransfers: vi.fn(),
    painAlerts: vi.fn(),
    submittedReviews: vi.fn(),
    programStarts: vi.fn(),
    welcomeUpdates: vi.fn(),
    membershipsEnding: vi.fn(),
    pendingStudentTransfers: vi.fn(),
    weekDoneCandidates: vi.fn(),
    weekPublishedCandidates: vi.fn(),
    finishedBlocks: vi.fn(),
    awaitingUploadReviews: vi.fn(),
    answeredReviews: vi.fn(),
    scheduledBroadcasts: vi.fn(),
    broadcastAudience: vi.fn(),
    broadcastedTodaySince: vi.fn(),
    markBroadcastSent: vi.fn(),
  };
  const sender = { send: vi.fn() };
  const studentSender = { send: vi.fn() };
  const dispatcher = { dispatch: vi.fn() };
  return {
    deps: {
      resolve: vi.fn(() => ({ source, sender, studentSender, dispatcher })),
      cronSecret: "secret" as string | undefined,
    },
  };
}

const call = (secret: string | undefined, header?: string, deps = setup().deps) =>
  handleNotificationsCron(new Request("http://app.test/api/cron/notifications", { headers: header === undefined ? {} : { authorization: header } }), {
    resolve: deps.resolve,
    cronSecret: secret,
  });

describe("handleNotificationsCron", () => {
  it("refuses everything when CRON_SECRET is not set", async () => {
    for (const secret of [undefined, "", "  "]) {
      const s = setup();
      const response = await call(secret, "Bearer secret", s.deps);
      expect(response.status).toBe(500);
      expect(s.deps.resolve).not.toHaveBeenCalled();
    }
  });

  it("answers 401 without the header or with a wrong secret, and touches nothing", async () => {
    for (const header of [undefined, "Bearer wrong", "wrong-secret", "Bearer secret-extra", "Basic secret"]) {
      const s = setup();
      const response = await call("secret", header, s.deps);
      expect(response.status).toBe(401);
      expect(s.deps.resolve).not.toHaveBeenCalled();
    }
  });

  it("answers 200 with the cron summary when the secret matches", async () => {
    runNotificationSweep.mockResolvedValue(SUMMARY);
    const s = setup();
    const response = await call("secret", "Bearer secret", s.deps);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(SUMMARY);
    expect(s.deps.resolve).toHaveBeenCalledTimes(1);
    expect(runNotificationSweep).toHaveBeenCalledWith(s.deps.resolve());
  });

  it("answers 500 without running the sweep when the collaborators cannot be built", async () => {
    const response = await handleNotificationsCron(new Request("http://app.test/x", { headers: { authorization: "Bearer secret" } }), {
      cronSecret: "secret",
      resolve: () => {
        throw new Error("SUPABASE_URL is not set");
      },
    });
    expect(response.status).toBe(500);
    expect(runNotificationSweep).not.toHaveBeenCalled();
  });
});
