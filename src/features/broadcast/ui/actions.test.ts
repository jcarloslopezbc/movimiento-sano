import { describe, expect, it, vi } from "vitest";

import type { BroadcastRepository, StudentMatch } from "../application/ports";
import type { BroadcastAudience } from "../domain/broadcast";

// The Server Actions of the message composer (push-notifications T9b: S3). The repository is
// mocked: the tests pin what each action validates, resolves and writes, never the database.
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(async () => {}) }));

const mocks = vi.hoisted(() => ({
  repository: {
    list: vi.fn<() => Promise<[]>>(async () => []),
    programs: vi.fn<() => Promise<[]>>(async () => []),
    studentByEmail: vi.fn<(lookup: string) => Promise<StudentMatch | null>>(async () => null),
    studentNames: vi.fn<(userIds: string[]) => Promise<Map<string, string>>>(async () => new Map()),
    countAudience: vi.fn<(audience: BroadcastAudience) => Promise<number>>(async () => 0),
    insert: vi.fn<(input: { title: string; body: string; url: string; audience: BroadcastAudience; scheduledAt: Date }) => Promise<void>>(
      async () => {},
    ),
    cancel: vi.fn<(id: string) => Promise<boolean>>(async () => false),
  } satisfies BroadcastRepository,
}));

vi.mock("../infrastructure/server-broadcast", () => ({
  staffBroadcastRepository: vi.fn(async () => mocks.repository),
}));

const { revalidatePath } = await import("next/cache");
const { cancelBroadcastAction, previewAudienceAction, sendBroadcastAction } = await import("./actions");
const { IDLE } = await import("./form-state");

const PATH = "/admin/mensajes";
const PROGRAM_ID = "11111111-1111-1111-1111-111111111111";
const USER_ID = "22222222-2222-2222-2222-222222222222";

function formData(values: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

const BASE = {
  title: "Clase especial",
  body: "Este sábado la clase empieza a las 9.",
  url: "",
  kind: "all",
  programId: "",
  days: "",
  studentEmail: "",
  scheduleMode: "now",
  scheduledAt: "",
};

describe("sendBroadcastAction", () => {
  it("rejects an empty title without touching storage", async () => {
    const state = await sendBroadcastAction(IDLE, formData({ ...BASE, title: "   " }));
    expect(state.status).toBe("error");
    expect(state.fieldErrors?.title).toBe("Escribe el título.");
    expect(mocks.repository.insert).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("rejects a body that is too long", async () => {
    const state = await sendBroadcastAction(IDLE, formData({ ...BASE, body: "x".repeat(161) }));
    expect(state.fieldErrors?.body).toContain("160");
    expect(mocks.repository.insert).not.toHaveBeenCalled();
  });

  it("rejects a link outside /app", async () => {
    const state = await sendBroadcastAction(IDLE, formData({ ...BASE, url: "https://ejemplo.com/app" }));
    expect(state.fieldErrors?.url).toBe("Escribe una ruta que empiece con /app (por ejemplo /app/avisos).");
    expect(mocks.repository.insert).not.toHaveBeenCalled();
  });

  it("rejects an audience parameter the composer never filled", async () => {
    const missing = await sendBroadcastAction(IDLE, formData({ ...BASE, kind: "program" }));
    expect(missing.fieldErrors?.audience).toBe("Elige el programa.");
    const outOfRange = await sendBroadcastAction(IDLE, formData({ ...BASE, kind: "inactive", days: "400" }));
    expect(outOfRange.fieldErrors?.audience).toContain("365");
    const malformed = await sendBroadcastAction(IDLE, formData({ ...BASE, kind: "student", studentEmail: "ana@correo.com", scheduledAt: "" }));
    // A student kind without a resolved user id is refused before storage.
    expect(malformed.status).toBe("error");
    expect(mocks.repository.insert).not.toHaveBeenCalled();
  });

  it("asks for the student email and reports when no alumna has it", async () => {
    const empty = await sendBroadcastAction(IDLE, formData({ ...BASE, kind: "student" }));
    expect(empty.fieldErrors?.studentEmail).toBe("Escribe el correo de la alumna.");
    mocks.repository.studentByEmail.mockResolvedValueOnce(null);
    const notFound = await sendBroadcastAction(IDLE, formData({ ...BASE, kind: "student", studentEmail: "nadie@correo.com" }));
    expect(notFound.fieldErrors?.studentEmail).toBe("No encontramos una alumna con ese correo.");
    expect(mocks.repository.studentByEmail).toHaveBeenCalledWith("nadie@correo.com");
    expect(mocks.repository.countAudience).not.toHaveBeenCalled();
    expect(mocks.repository.insert).not.toHaveBeenCalled();
  });

  it("schedules now for a resolved student, with her user id and the current instant", async () => {
    mocks.repository.studentByEmail.mockResolvedValueOnce({ userId: USER_ID, email: "ana@correo.com", displayName: "Ana" });
    const before = new Date();
    const state = await sendBroadcastAction(IDLE, formData({ ...BASE, kind: "student", studentEmail: "ana@correo.com" }));
    expect(state.status).toBe("saved");
    expect(state.message).toContain("próximos minutos");
    const insert = mocks.repository.insert.mock.calls.at(-1)![0];
    expect(insert.audience).toEqual({ kind: "student", user_id: USER_ID });
    expect(insert.scheduledAt.getTime()).toBeGreaterThanOrEqual(before.getTime());
    expect(insert.url).toBe("/app/avisos");
    expect(revalidatePath).toHaveBeenCalledWith(PATH);
  });

  it("schedules a future wall-clock time for all the students", async () => {
    const state = await sendBroadcastAction(IDLE, formData({ ...BASE, scheduleMode: "later", scheduledAt: "2030-02-01T09:00" }));
    expect(state.status).toBe("saved");
    const insert = mocks.repository.insert.mock.calls.at(-1)![0];
    expect(insert.audience).toEqual({ kind: "all" });
    expect(insert.scheduledAt.toISOString()).toBe("2030-02-01T15:00:00.000Z");
  });

  it("refuses a programmed time in the past or malformed", async () => {
    for (const scheduledAt of ["2020-01-01T09:00", "ayer"]) {
      const state = await sendBroadcastAction(IDLE, formData({ ...BASE, scheduleMode: "later", scheduledAt }));
      expect(state.status).toBe("error");
      expect(state.fieldErrors?.scheduledAt).toBeTruthy();
      expect(mocks.repository.insert).not.toHaveBeenCalled();
    }
  });

  it("reports a storage failure and keeps what the staff typed", async () => {
    mocks.repository.insert.mockRejectedValueOnce(new Error("down"));
    const state = await sendBroadcastAction(IDLE, formData({ ...BASE, title: "Hola", kind: "not_started" }));
    expect(state.status).toBe("error");
    expect(state.message).toContain("No pudimos programar");
    expect(state.values?.title).toBe("Hola");
  });
});

describe("previewAudienceAction", () => {
  it("counts the audience and labels it", async () => {
    mocks.repository.countAudience.mockResolvedValueOnce(4);
    expect(await previewAudienceAction({ kind: "all" })).toEqual({ count: 4, label: "Todas las alumnas" });
    expect(mocks.repository.countAudience).toHaveBeenCalledWith({ kind: "all" });
  });

  it("resolves the student email to her user id before counting", async () => {
    mocks.repository.studentByEmail.mockResolvedValueOnce({ userId: USER_ID, email: "ana@correo.com", displayName: "Ana" });
    mocks.repository.countAudience.mockResolvedValueOnce(1);
    const result = await previewAudienceAction({ kind: "student", studentEmail: "ana@correo.com" });
    expect(result).toEqual({ count: 1, label: "Una alumna: Ana" });
    expect(mocks.repository.countAudience).toHaveBeenCalledWith({ kind: "student", user_id: USER_ID });
  });

  it("reports an unknown student email", async () => {
    const result = await previewAudienceAction({ kind: "student", studentEmail: "nadie@correo.com" });
    expect(result).toEqual({ error: "No encontramos una alumna con ese correo." });
    expect(mocks.repository.countAudience).not.toHaveBeenCalled();
  });

  it("reports a missing or malformed audience parameter", async () => {
    expect(await previewAudienceAction({ kind: "student", studentEmail: "  " })).toEqual({ error: "Escribe el correo de la alumna." });
    expect(await previewAudienceAction({ kind: "program" })).toEqual({ error: "Elige el programa." });
    expect(await previewAudienceAction({ kind: "inactive", days: "400" })).toMatchObject({ error: expect.stringContaining("365") });
    expect(await previewAudienceAction({ kind: "todos" })).toEqual({ error: "Elige para quién va el mensaje." });
  });

  it("reports a count the database could not produce", async () => {
    mocks.repository.countAudience.mockRejectedValueOnce(new Error("rpc down"));
    expect(await previewAudienceAction({ kind: "all" })).toEqual({ error: "No pudimos contar la audiencia. Intenta de nuevo en un momento." });
  });
});

describe("cancelBroadcastAction", () => {
  it("cancels a scheduled broadcast and refreshes the page", async () => {
    mocks.repository.cancel.mockResolvedValueOnce(true);
    const result = await cancelBroadcastAction(PROGRAM_ID);
    expect(result).toEqual({ status: "saved", message: "Mensaje cancelado." });
    expect(mocks.repository.cancel).toHaveBeenCalledWith(PROGRAM_ID);
    expect(revalidatePath).toHaveBeenCalledWith(PATH);
  });

  it("says when the row is no longer scheduled", async () => {
    mocks.repository.cancel.mockResolvedValueOnce(false);
    expect(await cancelBroadcastAction(PROGRAM_ID)).toEqual({ status: "error", message: "Ya no está programado: recarga la página." });
  });

  it("refuses an id that is not a uuid without touching storage", async () => {
    expect(await cancelBroadcastAction("nope")).toEqual({ status: "error", message: "No encontramos ese mensaje." });
    expect(mocks.repository.cancel).not.toHaveBeenCalled();
  });

  it("reports a storage failure", async () => {
    mocks.repository.cancel.mockRejectedValueOnce(new Error("rpc down"));
    expect(await cancelBroadcastAction(PROGRAM_ID)).toEqual({ status: "error", message: "No pudimos cancelar. Intenta de nuevo en un momento." });
  });
});
