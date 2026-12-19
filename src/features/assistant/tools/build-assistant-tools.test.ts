import { describe, expect, it, vi } from "vitest";

import { saveProgram } from "@/features/program/application/edit-program";
import { fakeRepository } from "@/features/program/application/fake-repository.test-support";
import type { Program } from "@/features/program/domain/program";
import type { Offer } from "@/features/program/domain/sale";
import type { AlertRecord } from "@/features/alerts/domain/alerts";

import type { AssistantTool, ToolContext } from "../application/ports";
import { buildAssistantTools, type AssistantToolDeps } from "./build-assistant-tools";

const context: ToolContext = { actorId: "staff-1", conversationId: "conv-1" };
const PROGRAM_ID = "11111111-1111-4111-8111-111111111111";
const OFFER_ID = "22222222-2222-4222-8222-222222222222";

const program: Program = {
  id: PROGRAM_ID,
  slug: "guia",
  title: "Guía anual",
  kind: "annual_guide",
  durationWeeks: 48,
  isPublished: false,
  monthsPerPeriod: 2,
  weeksPerBlock: 4,
};
const offer: Offer = { id: OFFER_ID, programId: PROGRAM_ID, title: "Dos meses", periods: 1, priceMxn: 500, accessMonths: 2, isActive: true };

const alert: AlertRecord = {
  id: "a1",
  userId: "u1",
  student: "ana@example.com",
  kind: "pain_reported",
  status: "open",
  payload: { healthAnswers: ["lumbar surgery"] },
  createdAt: "2026-12-01T10:00:00Z",
  acknowledgedAt: null,
  resolvedAt: null,
  note: "private coach note",
  checkInNote: "my knee hurts, I take medication X",
};

function setup(overrides: Parameters<typeof fakeRepository>[0] = {}) {
  const content = fakeRepository({
    listPrograms: vi.fn(async () => [program]),
    getProgramOutline: vi.fn(async () => ({ ...program, blocks: [] })),
    listOffers: vi.fn(async () => [offer]),
    ...overrides,
  });
  const deps: AssistantToolDeps = {
    content,
    library: null,
    alerts: { list: vi.fn(async () => [alert]) },
    dashboard: {
      activeStudents: vi.fn(async () => []),
      pendingTransfers: vi.fn(async () => ({ count: 2, totalMxn: 1500 })),
    },
    today: () => "2026-12-05",
  };
  const tools = buildAssistantTools(deps);
  const tool = (name: string): AssistantTool => {
    const found = tools.find((candidate) => candidate.name === name);
    if (!found) throw new Error(`no tool ${name}`);
    return found;
  };
  return { content, deps, tools, tool };
}

describe("tool catalog", () => {
  it("has unique snake_case names and strict object schemas", () => {
    const { tools } = setup();
    expect(new Set(tools.map((tool) => tool.name)).size).toBe(tools.length);
    for (const tool of tools) {
      expect(tool.name).toMatch(/^[a-z]+(_[a-z]+)*$/);
      expect(tool.description.length).toBeGreaterThan(10);
      expect(tool.parameters).toMatchObject({ type: "object", additionalProperties: false });
      expect(Array.isArray(tool.parameters.required)).toBe(true);
      const properties = tool.parameters.properties as Record<string, unknown>;
      for (const key of tool.parameters.required as string[]) expect(properties).toHaveProperty(key);
    }
  });

  it("exposes no tool to confirm transfers or grant access manually", () => {
    const { tools } = setup();
    const names = tools.map((tool) => tool.name);
    for (const name of names.filter((candidate) => candidate !== "get_pending_transfers_summary")) {
      expect(name).not.toMatch(/transfer|grant|enroll|payment/);
    }
    expect(tools.find((tool) => tool.name === "get_pending_transfers_summary")?.kind).toBe("read");
  });

  it("marks only publishing and offers as confirm tools, and they implement execute", () => {
    const { tools } = setup();
    const confirm = tools.filter((tool) => tool.kind === "confirm").map((tool) => tool.name).sort();
    expect(confirm).toEqual(["create_offer", "publish_program", "unpublish_program", "update_offer"]);
    for (const tool of tools.filter((candidate) => candidate.kind === "confirm")) expect(tool.execute).toBeTypeOf("function");
  });
});

describe("draft tools", () => {
  it("create_program goes through the use case and stays unpublished even if asked otherwise", async () => {
    const { content, tool } = setup();
    const outcome = await tool("create_program").run(
      { slug: "nuevo", title: "Nuevo", kind: "core_sano", durationWeeks: 8, monthsPerPeriod: 2 },
      context,
    );
    expect(outcome).toMatchObject({ status: "ok", data: { id: "new-id" } });
    expect(content.saveProgram).toHaveBeenCalledWith(expect.objectContaining({ slug: "nuevo", isPublished: false }), undefined);
    // The schema does not even offer a publish flag; one sent anyway is rejected, never applied.
    const forced = await tool("create_program").run(
      { slug: "x", title: "X", kind: "core_sano", durationWeeks: 8, monthsPerPeriod: 2, isPublished: true },
      context,
    );
    expect(forced.status).toBe("error");
    expect(content.saveProgram).toHaveBeenCalledTimes(1);
  });

  it("returns an error outcome for invalid input without touching storage", async () => {
    const { content, tool } = setup();
    const outcome = await tool("create_program").run({ slug: "Bad Slug", title: "", kind: "x", durationWeeks: 0, monthsPerPeriod: 2 }, context);
    expect(outcome.status).toBe("error");
    expect(outcome.status === "error" && outcome.message).toMatch(/slug/);
    expect(content.saveProgram).not.toHaveBeenCalled();
    expect((await tool("create_program").run("nope", context)).status).toBe("error");
    expect((await tool("edit_program").run({ programId: "not-a-uuid", title: "A" }, context)).status).toBe("error");
  });

  it("edit_program keeps the stored publish state and merges the given fields", async () => {
    const draft = { ...program, isPublished: false };
    const { content, tool } = setup({ listPrograms: vi.fn(async () => [draft]) });
    const outcome = await tool("edit_program").run({ programId: PROGRAM_ID, title: "Nuevo título" }, context);
    expect(outcome.status).toBe("ok");
    expect(content.saveProgram).toHaveBeenCalledWith(expect.objectContaining({ title: "Nuevo título", slug: "guia", isPublished: false }), PROGRAM_ID);
  });

  it("maps use case results like slug_taken to an error outcome", async () => {
    const { tool } = setup({ saveProgram: vi.fn(async () => ({ status: "conflict" as const })) });
    const outcome = await tool("create_program").run({ slug: "guia", title: "A", kind: "core_sano", durationWeeks: 8, monthsPerPeriod: 2 }, context);
    expect(outcome).toMatchObject({ status: "error", message: expect.stringMatching(/slug/i) });
  });

  it("create_exercise accepts lists as arrays", async () => {
    const { content, tool } = setup();
    const outcome = await tool("create_exercise").run({ name: "Sentadilla", muscleGroups: ["piernas", "glúteos"] }, context);
    expect(outcome.status).toBe("ok");
    expect(content.saveExercise).toHaveBeenCalledWith(expect.objectContaining({ name: "Sentadilla", muscleGroups: ["piernas", "glúteos"] }), undefined);
  });

  it("behaves like the admin: same result calling the use case directly", async () => {
    const direct = fakeRepository();
    const result = await saveProgram(direct, { slug: "nuevo", title: "Nuevo", kind: "core_sano", durationWeeks: "8", monthsPerPeriod: "2", weeksPerBlock: "4" });
    expect(result).toEqual({ status: "saved", id: "new-id" });
    const { content, tool } = setup();
    await tool("create_program").run({ slug: "nuevo", title: "Nuevo", kind: "core_sano", durationWeeks: 8, monthsPerPeriod: 2 }, context);
    expect(content.saveProgram).toHaveBeenCalledWith(...(vi.mocked(direct.saveProgram).mock.calls[0] ?? []));
  });
});

// S6b: drafts on an already published program are proposed and run only after "Confirmar".
describe("published program content (S6b)", () => {
  const BLOCK_ID = "33333333-3333-4333-8333-333333333333";
  const TEMPLATE_ID = "44444444-4444-4444-8444-444444444444";
  const DAY_ID = "55555555-5555-4555-8555-555555555555";
  const DX_ID = "66666666-6666-4666-8666-666666666666";
  const EXERCISE_ID = "77777777-7777-4777-8777-777777777777";

  const block = {
    id: BLOCK_ID, programId: PROGRAM_ID, position: 3, title: "Mes 3", quote: null, goalMd: null, guidelinesMd: null,
    rpeMin: null, rpeMax: null, rirTarget: null, fatigueGate: null, progressionRule: "deload", weeks: [],
  };
  const template = {
    id: TEMPLATE_ID, programId: PROGRAM_ID, environment: "gym", level: "basic", title: "Fuerza base", coverWeeks: 4, progressionMd: null,
    days: [{ id: DAY_ID, templateId: TEMPLATE_ID, weekFrom: 1, weekTo: 4, dayIndex: 2, title: "Pierna", videoId: null, video: null }],
    blocks: [],
  };
  const dayExercise = {
    id: DX_ID, dayId: DAY_ID, position: 1, exerciseId: EXERCISE_ID, exerciseName: "Sentadilla", alternativeExerciseId: null, alternativeExerciseName: null,
    setsScheme: [{ count: 3, unit: "reps", amount: 10 }], restSeconds: null, restSecondsMax: null, tempo: null, intensityType: null,
    intensityValue: null, intensityValueMax: null, goalTag: null, supersetGroup: null, requiresReview: false, notesMd: null,
  };

  function withProgram(isPublished: boolean) {
    const stored = { ...program, isPublished };
    return setup({
      listPrograms: vi.fn(async () => [stored]),
      getProgramOutline: vi.fn(async () => ({ ...stored, blocks: [block] }) as never),
      listTemplates: vi.fn(async () => [template] as never),
      getTemplate: vi.fn(async () => template as never),
      listDayExercises: vi.fn(async () => [dayExercise] as never),
    });
  }

  const families: Array<{ tool: string; input: Record<string, unknown>; write: keyof ReturnType<typeof withProgram>["content"]; summary: RegExp }> = [
    { tool: "edit_program", input: { programId: PROGRAM_ID, title: "Nuevo título" }, write: "saveProgram", summary: /^Editar el programa publicado «Guía anual»: .*título.*«Nuevo título»/ },
    { tool: "create_block", input: { programId: PROGRAM_ID, position: 4, title: "Mes 4", progressionRule: "deload" }, write: "saveBlock", summary: /^Editar el programa publicado «Guía anual»: crear el bloque «Mes 4»/ },
    { tool: "edit_block", input: { programId: PROGRAM_ID, blockId: BLOCK_ID, title: "Otro mes" }, write: "saveBlock", summary: /^Editar el programa publicado «Guía anual»: .*bloque «Mes 3».*«Otro mes»/ },
    { tool: "create_routine", input: { programId: PROGRAM_ID, environment: "home", level: "basic", title: "En casa", coverWeeks: 4 }, write: "saveTemplate", summary: /crear la rutina «En casa»/ },
    { tool: "edit_routine", input: { programId: PROGRAM_ID, templateId: TEMPLATE_ID, title: "Fuerza 2" }, write: "saveTemplate", summary: /rutina «Fuerza base».*«Fuerza 2»/ },
    { tool: "create_day", input: { templateId: TEMPLATE_ID, weekFrom: 1, weekTo: 4, dayIndex: 3, title: "Brazo" }, write: "saveDay", summary: /crear el día «Brazo»/ },
    { tool: "edit_day", input: { templateId: TEMPLATE_ID, dayId: DAY_ID, title: "Pierna 2" }, write: "saveDay", summary: /día «Pierna».*«Pierna 2»/ },
    { tool: "add_day_exercise", input: { templateId: TEMPLATE_ID, dayId: DAY_ID, exerciseId: EXERCISE_ID }, write: "saveDayExercise", summary: /agregar un ejercicio al día «Pierna»/ },
    { tool: "edit_day_exercise", input: { templateId: TEMPLATE_ID, dayId: DAY_ID, dayExerciseId: DX_ID, restSeconds: 60 }, write: "saveDayExercise", summary: /«Sentadilla» del día «Pierna».*60/ },
    { tool: "remove_day_exercise", input: { dayId: DAY_ID, dayExerciseId: DX_ID }, write: "deleteDayExercise", summary: /quitar «Sentadilla» del día «Pierna»/ },
  ];

  for (const family of families) {
    it(`${family.tool}: proposes on a published program and only execute writes`, async () => {
      const { content, tool } = withProgram(true);
      const outcome = await tool(family.tool).run(family.input, context);
      expect(outcome).toMatchObject({ status: "needs_confirmation", proposal: { summary: expect.stringMatching(family.summary) } });
      expect(content[family.write]).not.toHaveBeenCalled();
      expect(tool(family.tool).execute).toBeTypeOf("function");
      const proposal = outcome.status === "needs_confirmation" ? outcome.proposal : null;
      const done = await tool(family.tool).execute?.(proposal?.input, context);
      expect(done?.status).toBe("ok");
      expect(content[family.write]).toHaveBeenCalledTimes(1);
    });

    it(`${family.tool}: writes directly on an unpublished program`, async () => {
      const { content, tool } = withProgram(false);
      const outcome = await tool(family.tool).run(family.input, context);
      expect(outcome.status).toBe("ok");
      expect(content[family.write]).toHaveBeenCalledTimes(1);
    });
  }

  it("validates on a published program before proposing, without writing", async () => {
    const { content, tool } = withProgram(true);
    const outcome = await tool("edit_block").run({ programId: PROGRAM_ID, blockId: BLOCK_ID, title: "" }, context);
    expect(outcome.status).toBe("error");
    expect(content.saveBlock).not.toHaveBeenCalled();
  });

  it("execute still validates its input", async () => {
    const { content, tool } = withProgram(true);
    const outcome = await tool("edit_block").execute?.({ programId: PROGRAM_ID, blockId: BLOCK_ID, title: "" }, context);
    expect(outcome?.status).toBe("error");
    expect(content.saveBlock).not.toHaveBeenCalled();
  });

  it("execute writes even if the program was unpublished meanwhile", async () => {
    const { content, tool } = withProgram(false);
    const done = await tool("edit_block").execute?.({ programId: PROGRAM_ID, blockId: BLOCK_ID, title: "Otro mes" }, context);
    expect(done?.status).toBe("ok");
    expect(content.saveBlock).toHaveBeenCalledTimes(1);
  });

  it("edit_program keeps the stored publish state when confirmed", async () => {
    const { content, tool } = withProgram(true);
    await tool("edit_program").execute?.({ programId: PROGRAM_ID, title: "Nuevo título" }, context);
    expect(content.saveProgram).toHaveBeenCalledWith(expect.objectContaining({ title: "Nuevo título", isPublished: true }), PROGRAM_ID);
  });

  it("catalog exercise creation and create_program stay direct whatever is published", async () => {
    const { content, tool } = withProgram(true);
    expect((await tool("create_exercise").run({ name: "Peso muerto" }, context)).status).toBe("ok");
    expect(content.saveExercise).toHaveBeenCalledTimes(1);
    expect((await tool("create_program").run({ slug: "otro", title: "Otro", kind: "core_sano", durationWeeks: 8, monthsPerPeriod: 2 }, context)).status).toBe("ok");
    expect(content.saveProgram).toHaveBeenCalledTimes(1);
  });
});

describe("confirm tools", () => {
  it("publish_program proposes without mutating, then execute publishes through the use case", async () => {
    const { content, tool } = setup();
    const publish = tool("publish_program");
    const outcome = await publish.run({ programId: PROGRAM_ID }, context);
    expect(outcome).toEqual({ status: "needs_confirmation", proposal: { summary: "Publicar el programa «Guía anual»", input: { programId: PROGRAM_ID } } });
    expect(content.saveProgram).not.toHaveBeenCalled();
    const done = await publish.execute?.({ programId: PROGRAM_ID }, context);
    expect(done?.status).toBe("ok");
    expect(content.saveProgram).toHaveBeenCalledWith(expect.objectContaining({ isPublished: true }), PROGRAM_ID);
  });

  it("unpublish_program proposes and executes", async () => {
    const published = { ...program, isPublished: true };
    const { content, tool } = setup({ listPrograms: vi.fn(async () => [published]) });
    const unpublish = tool("unpublish_program");
    const outcome = await unpublish.run({ programId: PROGRAM_ID }, context);
    expect(outcome).toMatchObject({ status: "needs_confirmation", proposal: { summary: "Despublicar el programa «Guía anual»" } });
    expect(content.saveProgram).not.toHaveBeenCalled();
    await unpublish.execute?.({ programId: PROGRAM_ID }, context);
    expect(content.saveProgram).toHaveBeenCalledWith(expect.objectContaining({ isPublished: false }), PROGRAM_ID);
  });

  it("update_offer proposes the price change and only execute writes", async () => {
    const { content, tool } = setup();
    const update = tool("update_offer");
    const outcome = await update.run({ programId: PROGRAM_ID, offerId: OFFER_ID, priceMxn: 650 }, context);
    expect(outcome).toMatchObject({ status: "needs_confirmation", proposal: { summary: "Cambiar el precio de la oferta «Dos meses» de $500 a $650" } });
    expect(content.saveOffer).not.toHaveBeenCalled();
    const proposal = outcome.status === "needs_confirmation" ? outcome.proposal : null;
    const done = await update.execute?.(proposal?.input, context);
    expect(done?.status).toBe("ok");
    expect(content.saveOffer).toHaveBeenCalledWith(PROGRAM_ID, expect.objectContaining({ priceMxn: 650, title: "Dos meses", isActive: true }), OFFER_ID);
  });

  it("update_offer lists every change on the card, not only the price", async () => {
    const { tool } = setup();
    const outcome = await tool("update_offer").run(
      { programId: PROGRAM_ID, offerId: OFFER_ID, priceMxn: 650, title: "Tres meses", accessMonths: 3, isActive: false },
      context,
    );
    expect(outcome).toMatchObject({
      status: "needs_confirmation",
      proposal: {
        summary: "Actualizar la oferta «Dos meses»: precio de $500 a $650; título a «Tres meses»; meses de acceso de 2 a 3; desactivarla",
      },
    });
  });

  it("rejects invalid confirm input in run and in execute", async () => {
    const { content, tool } = setup();
    expect((await tool("update_offer").run({ programId: PROGRAM_ID, offerId: OFFER_ID, priceMxn: -5 }, context)).status).toBe("error");
    expect((await tool("update_offer").execute?.({ programId: PROGRAM_ID, offerId: OFFER_ID, priceMxn: "abc" }, context))?.status).toBe("error");
    expect((await tool("publish_program").run({ programId: "x" }, context)).status).toBe("error");
    expect(content.saveOffer).not.toHaveBeenCalled();
  });

  it("create_offer proposes then creates", async () => {
    const { content, tool } = setup();
    const input = { programId: PROGRAM_ID, title: "Cuatro meses", periods: 2, priceMxn: 900, accessMonths: 4 };
    const outcome = await tool("create_offer").run(input, context);
    expect(outcome.status).toBe("needs_confirmation");
    expect(content.saveOffer).not.toHaveBeenCalled();
    await tool("create_offer").execute?.(input, context);
    expect(content.saveOffer).toHaveBeenCalledWith(PROGRAM_ID, expect.objectContaining({ title: "Cuatro meses", priceMxn: 900 }), undefined);
  });
});

describe("read tools", () => {
  it("lists programs with publish state", async () => {
    const { tool } = setup();
    const outcome = await tool("list_programs").run({}, context);
    expect(outcome).toMatchObject({ status: "ok", data: [{ id: PROGRAM_ID, title: "Guía anual", isPublished: false }] });
  });

  it("open alerts expose kind, student and date, never health answers or notes", async () => {
    const { tool } = setup();
    const outcome = await tool("list_open_alerts").run({}, context);
    expect(outcome).toMatchObject({ status: "ok", data: [{ kind: "pain_reported", student: "ana@example.com", createdAt: "2026-12-01T10:00:00Z" }] });
    const text = JSON.stringify(outcome);
    for (const secret of ["lumbar", "medication", "knee", "private coach note", "healthAnswers"]) expect(text).not.toContain(secret);
  });

  it("summarizes pending transfers and active students without personal data", async () => {
    const { deps, tool } = setup();
    expect(await tool("get_pending_transfers_summary").run({}, context)).toEqual({ status: "ok", data: { count: 2, totalMxn: 1500 } });
    vi.mocked(deps.dashboard.activeStudents).mockResolvedValue([
      { userId: "u1", enrollmentId: "e1", programId: PROGRAM_ID, programTitle: "Guía anual", startsOn: "2026-01-01", position: { blockPosition: 1, weekInBlock: 1 } },
    ]);
    const outcome = await tool("get_active_students_summary").run({}, context);
    expect(outcome).toEqual({ status: "ok", data: { total: 1, byProgram: [{ programTitle: "Guía anual", students: 1 }] } });
  });

  it("reports storage failures as an error outcome instead of throwing", async () => {
    const { tool } = setup({ listPrograms: vi.fn(async () => Promise.reject(new Error("boom"))) });
    expect((await tool("list_programs").run({}, context)).status).toBe("error");
  });
});

// Catalog exercises and library items are live for students: edits are always proposed first.
describe("catalog and library edits", () => {
  const EXERCISE_ID = "55555555-5555-4555-8555-555555555555";
  const ITEM_ID = "66666666-6666-4666-8666-666666666666";
  const CATEGORY_ID = "77777777-7777-4777-8777-777777777777";
  const exercise = { id: EXERCISE_ID, name: "Sentadilla", cuesMd: null, muscleGroups: ["piernas"], equipment: [] };
  const item = {
    id: ITEM_ID,
    categories: [{ categoryId: CATEGORY_ID, position: 1 }],
    level: null,
    bodyZones: ["cadera"],
    conditions: [],
    whenToUseMd: null,
    position: 1,
    video: { id: "v1", title: "Movilidad de cadera", durationSeconds: 90 },
  };
  const stored = () => setup({ getExercise: vi.fn(async () => exercise as never), getLibraryItem: vi.fn(async () => item as never) });

  it("edit_exercise proposes the change and only execute writes", async () => {
    const { content, tool } = stored();
    const outcome = await tool("edit_exercise").run({ exerciseId: EXERCISE_ID, name: "Sentadilla goblet" }, context);
    expect(outcome).toMatchObject({
      status: "needs_confirmation",
      proposal: { summary: expect.stringMatching(/^Editar el ejercicio «Sentadilla» del catálogo: cambiar el nombre a «Sentadilla goblet»/) },
    });
    expect(content.saveExercise).not.toHaveBeenCalled();
    const proposal = outcome.status === "needs_confirmation" ? outcome.proposal : null;
    const done = await tool("edit_exercise").execute?.(proposal?.input, context);
    expect(done?.status).toBe("ok");
    expect(content.saveExercise).toHaveBeenCalledWith(expect.objectContaining({ name: "Sentadilla goblet", muscleGroups: ["piernas"] }), EXERCISE_ID);
  });

  it("edit_library_item proposes the change and only execute writes", async () => {
    const { content, tool } = stored();
    const outcome = await tool("edit_library_item").run({ itemId: ITEM_ID, whenToUseMd: "Antes de pierna" }, context);
    expect(outcome).toMatchObject({
      status: "needs_confirmation",
      proposal: { summary: expect.stringMatching(/^Editar «Movilidad de cadera» de la biblioteca: cambiar cuándo usarlo a «Antes de pierna»/) },
    });
    expect(content.updateLibraryItem).not.toHaveBeenCalled();
    const proposal = outcome.status === "needs_confirmation" ? outcome.proposal : null;
    const done = await tool("edit_library_item").execute?.(proposal?.input, context);
    expect(done?.status).toBe("ok");
    expect(content.updateLibraryItem).toHaveBeenCalledTimes(1);
  });

  it("edit_library_item keeps the stored categories and replaces them when asked", async () => {
    const { content, tool } = stored();
    await tool("edit_library_item").execute?.({ itemId: ITEM_ID, level: "basic" }, context);
    expect(content.updateLibraryItem).toHaveBeenLastCalledWith(ITEM_ID, expect.objectContaining({ categoryIds: [CATEGORY_ID] }));
    const OTHER = "88888888-8888-4888-8888-888888888888";
    await tool("edit_library_item").execute?.({ itemId: ITEM_ID, categoryIds: [CATEGORY_ID, OTHER] }, context);
    expect(content.updateLibraryItem).toHaveBeenLastCalledWith(ITEM_ID, expect.objectContaining({ categoryIds: [CATEGORY_ID, OTHER] }));
  });

  it("list_library_categories and list_library_items expose category ids", async () => {
    const { tool } = setup({
      listLibraryCategories: vi.fn(async () => [{ id: CATEGORY_ID, name: "Movilidad articular", position: 2 }]),
      listLibraryItems: vi.fn(async () => [item as never]),
    });
    expect(await tool("list_library_categories").run({}, context)).toEqual({ status: "ok", data: [{ id: CATEGORY_ID, name: "Movilidad articular", position: 2 }] });
    expect(await tool("list_library_items").run({}, context)).toMatchObject({ status: "ok", data: [{ id: ITEM_ID, categoryIds: [CATEGORY_ID] }] });
  });

  it("create_library_item needs at least one category", async () => {
    const { content, tool } = setup();
    expect((await tool("create_library_item").run({ videoGuid: "g" }, context)).status).toBe("error");
    expect((await tool("create_library_item").run({ videoGuid: "g", categoryIds: [] }, context)).status).toBe("error");
    expect(content.createLibraryItem).not.toHaveBeenCalled();
  });

  it("create_library_category saves it and rename_library_category proposes first", async () => {
    const { content, tool } = setup({ listLibraryCategories: vi.fn(async () => [{ id: CATEGORY_ID, name: "Movilidad", position: 1 }]) });
    expect((await tool("create_library_category").run({ name: "Respiración" }, context)).status).toBe("ok");
    expect(content.saveLibraryCategory).toHaveBeenCalledWith({ name: "Respiración" }, undefined);
    const outcome = await tool("rename_library_category").run({ categoryId: CATEGORY_ID, name: "Movilidad articular" }, context);
    expect(outcome).toMatchObject({ status: "needs_confirmation", proposal: { summary: expect.stringContaining("«Movilidad»") } });
    expect(content.saveLibraryCategory).toHaveBeenCalledTimes(1);
  });

  it("validates before proposing, without writing", async () => {
    const { content, tool } = stored();
    expect((await tool("edit_exercise").run({ exerciseId: EXERCISE_ID, name: "" }, context)).status).toBe("error");
    expect((await tool("edit_library_item").run({ itemId: ITEM_ID, categoryIds: "nope" }, context)).status).toBe("error");
    expect(content.saveExercise).not.toHaveBeenCalled();
    expect(content.updateLibraryItem).not.toHaveBeenCalled();
  });

  it("reports a missing exercise or item without proposing", async () => {
    const { tool } = setup();
    expect(await tool("edit_exercise").run({ exerciseId: EXERCISE_ID, name: "X" }, context)).toMatchObject({ status: "error", message: expect.stringMatching(/not found/i) });
    expect(await tool("edit_library_item").execute?.({ itemId: ITEM_ID, level: "basic" }, context)).toMatchObject({ status: "error", message: expect.stringMatching(/not found/i) });
  });
});
