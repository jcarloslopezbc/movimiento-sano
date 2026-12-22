import { beforeEach, describe, expect, it, vi } from "vitest";

const { handleNotificationsCron } = vi.hoisted(() => ({ handleNotificationsCron: vi.fn() }));
vi.mock("@/features/notification-cron/ui/notifications-cron-handler", () => ({ handleNotificationsCron }));
vi.mock("next/server", () => ({ connection: async () => undefined }));
vi.mock("server-only", () => ({}));

const { GET } = await import("./route");

describe("GET /api/cron/notifications", () => {
  beforeEach(() => {
    handleNotificationsCron.mockReset();
    vi.unstubAllEnvs();
  });

  it("wires the handler with CRON_SECRET and the real collaborators builder", async () => {
    vi.stubEnv("CRON_SECRET", "s3cr3t");
    handleNotificationsCron.mockResolvedValue(new Response("ok"));
    const request = new Request("http://app.test/api/cron/notifications", { headers: { authorization: "Bearer s3cr3t" } });
    const response = await GET(request);
    expect(response).toBeInstanceOf(Response);
    expect(handleNotificationsCron).toHaveBeenCalledTimes(1);
    const [calledRequest, deps] = handleNotificationsCron.mock.calls[0]!;
    expect(calledRequest).toBe(request);
    expect(deps.cronSecret).toBe("s3cr3t");
    // The collaborators build only after the handler has authenticated the request.
    expect(typeof deps.resolve).toBe("function");
  });

  it("reads CRON_SECRET per request, so a run without it still wires the undefined secret", async () => {
    delete process.env.CRON_SECRET;
    handleNotificationsCron.mockResolvedValue(new Response("Cron not configured", { status: 500 }));
    const response = await GET(new Request("http://app.test/api/cron/notifications"));
    expect(response.status).toBe(500);
    expect(handleNotificationsCron.mock.calls[0]![1].cronSecret).toBeUndefined();
  });
});
