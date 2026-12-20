import { saveBlock, saveProgram, type RawInput } from "@/features/program/application/edit-program";
import { deleteDayExercise, saveDayExercise } from "@/features/program/application/edit-day-exercise";
import { saveExercise } from "@/features/program/application/edit-exercise";
import { createLibraryItem, saveLibraryCategory, updateLibraryItem } from "@/features/program/application/edit-library";
import { saveDay, saveTemplate } from "@/features/program/application/edit-routine";
import { formatSetsScheme, GOAL_TAGS, INTENSITY_TYPES, PER_SIDE } from "@/features/program/domain/day-exercise";
import { PROGRESSION_RULES, PROGRAM_KINDS } from "@/features/program/domain/program";
import { TRAINING_ENVIRONMENTS, TRAINING_LEVELS } from "@/features/program/domain/routine";

import type { ContentRepository } from "@/features/program/application/ports";
import type { Program } from "@/features/program/domain/program";
import type { WorkoutTemplate } from "@/features/program/domain/routine";

import type { AssistantTool, ToolOutcome } from "../application/ports";
import type { AssistantToolDeps } from "./build-assistant-tools";
import { type Args, bool, defineTool, error, failureMessage, id, int, list, num, oneOf, ok, type Props, type RawValue, requireIds, savedOutcome, str } from "./kit";

// Drafts (S5): create and edit content through the admin use cases, so the validation is the one
// the admin forms get. Nothing here publishes: new programs are created unpublished and edits keep
// the stored publish state (publishing is a confirm tool, S6). Content of an already published
// program is proposed and only written after "Confirmar" (S6b, `contentTool`). Catalog exercises
// and library items are live for students, so their edits are always proposed (`liveTool`).

const PROGRAM: Props = {
  slug: str("URL slug: lowercase letters, digits and hyphens"),
  title: str("Program title"),
  kind: oneOf(PROGRAM_KINDS, "Program kind"),
  durationWeeks: int("Duration in weeks"),
  monthsPerPeriod: int("Blocks per sale period, 1-12"),
  weeksPerBlock: int("Weeks in each block: 4 (default) or 8"),
};
const BLOCK: Props = {
  position: int("Position of the block in the program, 1 or more"),
  title: str("Block title"),
  quote: str("Motivational quote (optional)"),
  goalMd: str("Goal in Markdown (optional)"),
  guidelinesMd: str("Guidelines in Markdown (optional)"),
  rpeMin: num("Lowest target RPE, one decimal (optional)"),
  rpeMax: num("Highest target RPE, one decimal (optional)"),
  rirTarget: int("Target reps in reserve (optional)"),
  fatigueGate: int("Fatigue gate 1-10 (optional)"),
  progressionRule: oneOf(PROGRESSION_RULES, "Progression rule"),
};
const TEMPLATE: Props = {
  environment: oneOf(TRAINING_ENVIRONMENTS, "Where it is trained"),
  level: oneOf(TRAINING_LEVELS, "Training level; leave it out for a routine that serves every level"),
  title: str("Routine title"),
  coverWeeks: int("Weeks the routine covers"),
  progressionMd: str("How the routine progresses week by week, Markdown (optional)"),
};
const DAY: Props = {
  weekFrom: int("First week the day repeats"),
  weekTo: int("Last week the day repeats"),
  dayIndex: int("Weekday number, 1-5"),
  title: str("Day title"),
};
const DAY_EXERCISE: Props = {
  exerciseId: id("Catalog exercise id"),
  alternativeExerciseId: id("Alternative catalog exercise id (optional)"),
  setsScheme: str('Sets scheme such as "8-10×3" or "12×2 + máx×1 @ligero" (optional)'),
  restSeconds: int("Rest in seconds (optional)"),
  restSecondsMax: int("Longest rest in seconds (optional)"),
  tempo: str("Tempo (optional)"),
  intensityType: oneOf(INTENSITY_TYPES, "Intensity scale (optional)"),
  intensityValue: num("Intensity value for the scale (optional)"),
  intensityValueMax: num("Highest intensity value (optional)"),
  secondIntensityType: oneOf(INTENSITY_TYPES, 'Second intensity scale, other than the first, as in "RIR 2 / RPE 7-8" (optional)'),
  secondIntensityValue: num("Second intensity value (optional)"),
  secondIntensityValueMax: num("Highest second intensity value (optional)"),
  perSide: oneOf(PER_SIDE, 'The sets count per side, per leg or per arm, as in "10×3 por pierna" (optional)'),
  goalTag: oneOf(GOAL_TAGS, "Goal tag (optional)"),
  supersetGroup: str("Superset group label (optional)"),
  requiresReview: bool("Needs the coach's review"),
  notesMd: str("Notes in Markdown (optional)"),
};
const EXERCISE: Props = {
  name: str("Exercise name"),
  cuesMd: str("Technique cues in Markdown (optional)"),
  muscleGroups: list("Muscle groups (optional)"),
  equipment: list("Equipment (optional)"),
};
const LIBRARY: Props = {
  categoryIds: list("Ids of the library categories it shows in (at least one; see list_library_categories)"),
  level: oneOf(TRAINING_LEVELS, "Level (optional)"),
  bodyZones: list("Body zones (optional)"),
  conditions: list("Conditions it helps with (optional)"),
  whenToUseMd: str("When to use it, Markdown (optional)"),
};

const keys = (props: Props) => Object.keys(props);
const without = (props: Props, ...names: string[]): Props => Object.fromEntries(Object.entries(props).filter(([key]) => !names.includes(key)));

// Fields given by the model, as strings like a form sends them.
function pick(args: Args, fields: string[]): Record<string, RawValue> {
  return Object.fromEntries(fields.filter((field) => args.has(field)).map((field) => [field, args.raw[field]]));
}

// The stored values with the given fields replaced, so an edit changes only what was asked.
function merge(current: Record<string, RawValue>, args: Args, fields: string[]): Record<string, RawValue> {
  return { ...current, ...pick(args, fields) };
}

const text = (value: unknown): string => (value === null || value === undefined ? "" : String(value));
// The form sends the checked categories as a list; tool arguments reach the use cases as strings.
function libraryRaw(raw: Record<string, RawValue>) {
  const { categoryIds, ...rest } = raw;
  return { ...rest, ...(categoryIds === undefined ? {} : { categoryIds: text(categoryIds).split(",") }) };
}

const NOT_FOUND = error("Not found: check the ids with the list tools.");

const LABELS: Record<string, string> = {
  slug: "el slug", title: "el título", kind: "el tipo", durationWeeks: "la duración (semanas)", monthsPerPeriod: "los bloques por periodo", weeksPerBlock: "las semanas por bloque",
  position: "la posición", quote: "la cita", goalMd: "el objetivo", guidelinesMd: "las pautas", rpeMin: "el RPE mínimo", rpeMax: "el RPE máximo",
  rirTarget: "las repeticiones en reserva", fatigueGate: "el umbral de fatiga", progressionRule: "la regla de progresión",
  environment: "el lugar", level: "el nivel", coverWeeks: "las semanas que cubre", progressionMd: "la progresión",
  weekFrom: "la semana inicial", weekTo: "la semana final", dayIndex: "el día de la semana", exerciseId: "el ejercicio",
  alternativeExerciseId: "el ejercicio alternativo", setsScheme: "las series", restSeconds: "el descanso (s)", restSecondsMax: "el descanso máximo (s)",
  tempo: "el tempo", intensityType: "la escala de intensidad", intensityValue: "la intensidad", intensityValueMax: "la intensidad máxima",
  secondIntensityType: "la escala de la segunda intensidad", secondIntensityValue: "la segunda intensidad", secondIntensityValueMax: "la segunda intensidad máxima", perSide: "el lado de las series",
  goalTag: "la meta", supersetGroup: "el grupo de superserie", requiresReview: "la revisión de la coach", notesMd: "las notas",
  name: "el nombre", cuesMd: "las indicaciones técnicas", muscleGroups: "los grupos musculares", equipment: "el equipo",
  categoryIds: "las categorías", bodyZones: "las zonas del cuerpo", conditions: "las condiciones", whenToUseMd: "cuándo usarlo",
};

// "cambiar el título a «X»; el descanso (s) a «60»": the fields the model sent, for the proposal card.
function changes(args: Args, fields: string[]): string {
  const given = fields.filter((field) => args.has(field)).map((field) => {
    const value = text(args.raw[field]);
    return `${LABELS[field] ?? field} a «${value.length > 60 ? `${value.slice(0, 57)}…` : value}»`;
  });
  return given.length > 0 ? `cambiar ${given.join("; ")}` : "sin cambios en los campos";
}

// Where a content tool's change lands: the program (published or not) and, when known, the routine.
type Located = { program: Program; template: WorkoutTemplate | null };

const dayTitle = (located: Located, args: Args): string => text(located.template?.days.find((day) => day.id === args.raw.dayId)?.title);

// A repository whose writes succeed without storing anything: lets a proposal run the same use case
// validation as the real write, so the coach is never asked to confirm input that would be refused.
const WRITE_METHOD = /^(save|delete|set|create|update|register)/;
function dryRun(repository: ContentRepository): ContentRepository {
  return new Proxy(repository, {
    get(target, property, receiver) {
      if (typeof property === "string" && WRITE_METHOD.test(property)) return async () => ({ status: "ok", value: "dry-run" });
      return Reflect.get(target, property, receiver);
    },
  });
}

type ContentSpec = {
  name: string;
  description: string;
  properties: Props;
  required: string[];
  // Ids the model must pass as uuids.
  ids: string[];
  locate(args: Args): Promise<Located | null>;
  write(repository: ContentRepository, args: Args): Promise<ToolOutcome>;
  // What changes, for the proposal summary.
  describe(args: Args, located: Located, repository: ContentRepository): Promise<string>;
};

export function draftTools({ content, library }: AssistantToolDeps): AssistantTool[] {
  const programOf = async (programId: unknown): Promise<Program | null> => (await content.listPrograms()).find((program) => program.id === programId) ?? null;
  const byProgramId = async (args: Args): Promise<Located | null> => {
    const program = await programOf(args.raw.programId);
    return program && { program, template: null };
  };
  const byTemplate = async (args: Args): Promise<Located | null> => {
    const template = await content.getTemplate(args.raw.templateId as string);
    const program = template && (await programOf(template.programId));
    return program && template && { program, template };
  };
  // Only the day is known: find the routine that holds it.
  const byDay = async (args: Args): Promise<Located | null> => {
    for (const program of await content.listPrograms()) {
      const template = (await content.listTemplates(program.id)).find((candidate) => candidate.days.some((day) => day.id === args.raw.dayId));
      if (template) return { program, template };
    }
    return null;
  };

  // A draft on content of a published program (S6b): `run` validates and proposes, `execute` writes,
  // through the same write; on an unpublished program `run` writes directly.
  function contentTool(spec: ContentSpec): AssistantTool {
    const checked = (args: Args) => requireIds(args, spec.ids);
    return defineTool({
      name: spec.name,
      description: spec.description,
      kind: "draft",
      properties: spec.properties,
      required: spec.required,
      run: async (args) => {
        const invalid = checked(args);
        if (invalid) return error(invalid);
        const located = await spec.locate(args);
        if (!located) return NOT_FOUND;
        if (!located.program.isPublished) return spec.write(content, args);
        const trial = await spec.write(dryRun(content), args);
        if (trial.status !== "ok") return trial;
        const summary = `Editar el programa publicado «${located.program.title}»: ${await spec.describe(args, located, content)}`;
        return { status: "needs_confirmation", proposal: { summary, input: args.raw } };
      },
      execute: async (args) => {
        const invalid = checked(args);
        return invalid ? error(invalid) : spec.write(content, args);
      },
    });
  }

  // An edit to content students see right away: `run` validates with a dry run and proposes,
  // `execute` writes. `write` reads the stored record itself, so a confirm applies to fresh data.
  function liveTool(spec: Omit<ContentSpec, "locate" | "describe"> & { describe(args: Args): Promise<string | null> }): AssistantTool {
    const checked = (args: Args) => requireIds(args, spec.ids);
    return defineTool({
      name: spec.name,
      description: spec.description,
      kind: "draft",
      properties: spec.properties,
      required: spec.required,
      run: async (args) => {
        const invalid = checked(args);
        if (invalid) return error(invalid);
        const summary = await spec.describe(args);
        if (summary === null) return NOT_FOUND;
        const trial = await spec.write(dryRun(content), args);
        if (trial.status !== "ok") return trial;
        return { status: "needs_confirmation", proposal: { summary, input: args.raw } };
      },
      execute: async (args) => {
        const invalid = checked(args);
        return invalid ? error(invalid) : spec.write(content, args);
      },
    });
  }

  return [
    defineTool({
      name: "create_program",
      description: "Creates a program as a draft. It is always created unpublished; publishing needs the coach's confirmation (publish_program).",
      kind: "draft",
      properties: PROGRAM,
      required: keys(PROGRAM).filter((key) => key !== "weeksPerBlock"),
      run: async (args) => {
        // The block length is optional for the model: a program lasts 4 weeks per block unless said otherwise.
        const raw = { weeksPerBlock: "4", ...pick(args, keys(PROGRAM)), isPublished: false };
        return savedOutcome(await saveProgram(content, raw as RawInput<never>), () => `Programa «${text(args.raw.title)}» creado sin publicar`);
      },
    }),
    contentTool({
      name: "edit_program",
      description: "Edits the given fields of a program. It never changes whether the program is published. On a published program it proposes the change and waits for the coach's confirmation.",
      properties: { programId: id("Program id"), ...without(PROGRAM) },
      required: ["programId"],
      ids: ["programId"],
      locate: byProgramId,
      write: async (repo, args) => {
        const current = (await repo.listPrograms()).find((program) => program.id === args.raw.programId);
        if (!current) return NOT_FOUND;
        const stored = { ...current, durationWeeks: String(current.durationWeeks), monthsPerPeriod: String(current.monthsPerPeriod), weeksPerBlock: String(current.weeksPerBlock) };
        const raw = merge(stored, args, keys(PROGRAM));
        raw.isPublished = current.isPublished;
        return savedOutcome(await saveProgram(repo, raw as RawInput<never>, current.id), () => `Programa «${text(raw.title)}» actualizado`);
      },
      describe: async (args) => changes(args, keys(PROGRAM)),
    }),
    contentTool({
      name: "create_block",
      description: "Creates a block (a month) in a program. On a published program it proposes the change and waits for the coach's confirmation.",
      properties: { programId: id("Program id"), ...BLOCK },
      required: ["programId", "position", "title", "progressionRule"],
      ids: ["programId"],
      locate: byProgramId,
      write: async (repo, args) => savedOutcome(await saveBlock(repo, args.raw.programId as string, pick(args, keys(BLOCK))), () => `Bloque «${text(args.raw.title)}» creado`),
      describe: async (args) => `crear el bloque «${text(args.raw.title)}» (posición ${text(args.raw.position)})`,
    }),
    contentTool({
      name: "edit_block",
      description: "Edits the given fields of a block. On a published program it proposes the change and waits for the coach's confirmation.",
      properties: { programId: id("Program id"), blockId: id("Block id"), ...without(BLOCK) },
      required: ["programId", "blockId"],
      ids: ["programId", "blockId"],
      locate: byProgramId,
      write: async (repo, args) => {
        const block = (await repo.getProgramOutline(args.raw.programId as string))?.blocks.find((candidate) => candidate.id === args.raw.blockId);
        if (!block) return NOT_FOUND;
        const stored: Record<string, RawValue> = Object.fromEntries(keys(BLOCK).map((field) => [field, text(block[field as keyof typeof block])]));
        const raw = merge(stored, args, keys(BLOCK));
        return savedOutcome(await saveBlock(repo, block.programId, raw, block.id), () => `Bloque «${text(raw.title)}» actualizado`);
      },
      describe: async (args, _located, repo) => {
        const block = (await repo.getProgramOutline(args.raw.programId as string))?.blocks.find((candidate) => candidate.id === args.raw.blockId);
        return `en el bloque «${text(block?.title)}», ${changes(args, keys(BLOCK))}`;
      },
    }),
    contentTool({
      name: "create_routine",
      description: "Creates a routine (environment, and a level or every level) in a program. On a published program it proposes the change and waits for the coach's confirmation.",
      properties: { programId: id("Program id"), ...TEMPLATE },
      required: ["programId", "environment", "title", "coverWeeks"],
      ids: ["programId"],
      locate: byProgramId,
      write: async (repo, args) => savedOutcome(await saveTemplate(repo, args.raw.programId as string, pick(args, keys(TEMPLATE))), () => `Rutina «${text(args.raw.title)}» creada`),
      describe: async (args) => `crear la rutina «${text(args.raw.title)}»`,
    }),
    contentTool({
      name: "edit_routine",
      description: "Edits the given fields of a routine. On a published program it proposes the change and waits for the coach's confirmation.",
      properties: { programId: id("Program id"), templateId: id("Routine id"), ...without(TEMPLATE) },
      required: ["programId", "templateId"],
      ids: ["programId", "templateId"],
      locate: byProgramId,
      write: async (repo, args) => {
        const template = await repo.getTemplate(args.raw.templateId as string);
        if (!template || template.programId !== args.raw.programId) return NOT_FOUND;
        const stored: Record<string, RawValue> = Object.fromEntries(keys(TEMPLATE).map((field) => [field, text(template[field as keyof typeof template])]));
        const raw = merge(stored, args, keys(TEMPLATE));
        return savedOutcome(await saveTemplate(repo, template.programId, raw, template.id), () => `Rutina «${text(raw.title)}» actualizada`);
      },
      describe: async (args, _located, repo) => `en la rutina «${text((await repo.getTemplate(args.raw.templateId as string))?.title)}», ${changes(args, keys(TEMPLATE))}`,
    }),
    contentTool({
      name: "create_day",
      description: "Creates a training day in a routine. On a published program it proposes the change and waits for the coach's confirmation.",
      properties: { templateId: id("Routine id"), ...DAY },
      required: ["templateId", ...keys(DAY)],
      ids: ["templateId"],
      locate: byTemplate,
      write: async (repo, args) => savedOutcome(await saveDay(repo, args.raw.templateId as string, pick(args, keys(DAY))), () => `Día «${text(args.raw.title)}» creado`),
      describe: async (args) => `crear el día «${text(args.raw.title)}»`,
    }),
    contentTool({
      name: "edit_day",
      description: "Edits the given fields of a routine day. On a published program it proposes the change and waits for the coach's confirmation.",
      properties: { templateId: id("Routine id"), dayId: id("Day id"), ...without(DAY) },
      required: ["templateId", "dayId"],
      ids: ["templateId", "dayId"],
      locate: byTemplate,
      write: async (repo, args) => {
        const day = (await repo.getTemplate(args.raw.templateId as string))?.days.find((candidate) => candidate.id === args.raw.dayId);
        if (!day) return NOT_FOUND;
        const stored: Record<string, RawValue> = Object.fromEntries(keys(DAY).map((field) => [field, text(day[field as keyof typeof day])]));
        const raw = merge(stored, args, keys(DAY));
        return savedOutcome(await saveDay(repo, day.templateId, raw, day.id), () => `Día «${text(raw.title)}» actualizado`);
      },
      describe: async (args, located) => `en el día «${dayTitle(located, args)}», ${changes(args, keys(DAY))}`,
    }),
    contentTool({
      name: "add_day_exercise",
      description: "Adds a catalog exercise to a routine day (goes last in the day). On a published program it proposes the change and waits for the coach's confirmation.",
      properties: { templateId: id("Routine id"), dayId: id("Day id"), ...DAY_EXERCISE },
      required: ["templateId", "dayId", "exerciseId"],
      ids: ["templateId", "dayId"],
      locate: byTemplate,
      write: async (repo, args) => {
        const raw = pick(args, keys(DAY_EXERCISE));
        return savedOutcome(await saveDayExercise(repo, args.raw.templateId as string, args.raw.dayId as string, raw), () => "Ejercicio agregado al día");
      },
      describe: async (args, located) => `agregar un ejercicio al día «${dayTitle(located, args)}»`,
    }),
    contentTool({
      name: "edit_day_exercise",
      description: "Edits the given fields of an exercise of a routine day. On a published program it proposes the change and waits for the coach's confirmation.",
      properties: { templateId: id("Routine id"), dayId: id("Day id"), dayExerciseId: id("Day exercise id"), ...without(DAY_EXERCISE, "exerciseId"), exerciseId: id("Catalog exercise id (optional)") },
      required: ["templateId", "dayId", "dayExerciseId"],
      ids: ["templateId", "dayId", "dayExerciseId"],
      locate: byTemplate,
      write: async (repo, args) => {
        const current = (await repo.listDayExercises(args.raw.dayId as string)).find((row) => row.id === args.raw.dayExerciseId);
        if (!current) return NOT_FOUND;
        const stored: Record<string, RawValue> = Object.fromEntries(
          keys(DAY_EXERCISE).map((field) => [field, field === "setsScheme" ? formatSetsScheme(current.setsScheme) : typeof current[field as keyof typeof current] === "boolean" ? (current[field as keyof typeof current] as boolean) : text(current[field as keyof typeof current])]),
        );
        const raw = merge(stored, args, keys(DAY_EXERCISE));
        return savedOutcome(await saveDayExercise(repo, args.raw.templateId as string, args.raw.dayId as string, raw, current.id), () => "Ejercicio del día actualizado");
      },
      describe: async (args, located, repo) => {
        const current = (await repo.listDayExercises(args.raw.dayId as string)).find((row) => row.id === args.raw.dayExerciseId);
        return `en «${text(current?.exerciseName)}» del día «${dayTitle(located, args)}», ${changes(args, keys(DAY_EXERCISE))}`;
      },
    }),
    contentTool({
      name: "remove_day_exercise",
      description: "Removes an exercise from a routine day (the catalog exercise stays). On a published program it proposes the change and waits for the coach's confirmation.",
      properties: { dayId: id("Day id"), dayExerciseId: id("Day exercise id") },
      required: ["dayId", "dayExerciseId"],
      ids: ["dayId", "dayExerciseId"],
      locate: byDay,
      write: async (repo, args) => {
        const result = await deleteDayExercise(repo, args.raw.dayId as string, args.raw.dayExerciseId as string);
        return result.status === "deleted" ? ok({ summary: "Ejercicio quitado del día" }) : error(failureMessage(result));
      },
      describe: async (args, located, repo) => {
        const current = (await repo.listDayExercises(args.raw.dayId as string)).find((row) => row.id === args.raw.dayExerciseId);
        return `quitar «${text(current?.exerciseName)}» del día «${dayTitle(located, args)}»`;
      },
    }),
    defineTool({
      name: "create_exercise",
      description: "Creates an exercise in the catalog.",
      kind: "draft",
      properties: EXERCISE,
      required: ["name"],
      run: async (args) => savedOutcome(await saveExercise(content, pick(args, keys(EXERCISE))), () => `Ejercicio «${text(args.raw.name)}» creado`),
    }),
    liveTool({
      name: "edit_exercise",
      description: "Edits the given fields of a catalog exercise. Students see the catalog live, so it proposes the change and waits for the coach's confirmation.",
      properties: { exerciseId: id("Catalog exercise id"), ...without(EXERCISE) },
      required: ["exerciseId"],
      ids: ["exerciseId"],
      write: async (repo, args) => {
        const current = await repo.getExercise(args.raw.exerciseId as string);
        if (!current) return NOT_FOUND;
        const stored = { name: current.name, cuesMd: text(current.cuesMd), muscleGroups: current.muscleGroups.join(", "), equipment: current.equipment.join(", ") };
        const raw = merge(stored, args, keys(EXERCISE));
        return savedOutcome(await saveExercise(repo, raw, current.id), () => `Ejercicio «${text(raw.name)}» actualizado`);
      },
      describe: async (args) => {
        const current = await content.getExercise(args.raw.exerciseId as string);
        return current && `Editar el ejercicio «${current.name}» del catálogo: ${changes(args, keys(EXERCISE))}`;
      },
    }),
    defineTool({
      name: "create_library_item",
      description: "Adds an item to the video library from a video already uploaded to Bunny (its guid).",
      kind: "draft",
      properties: { videoGuid: str("Bunny video guid"), ...LIBRARY },
      required: ["videoGuid", "categoryIds"],
      run: async (args) =>
        savedOutcome(await createLibraryItem(content, library, libraryRaw(pick(args, keys(LIBRARY))), args.raw.videoGuid), () => "Elemento agregado a la biblioteca"),
    }),
    liveTool({
      name: "edit_library_item",
      description: "Edits the given fields of a library item (the video does not change). Students see the library live, so it proposes the change and waits for the coach's confirmation.",
      properties: { itemId: id("Library item id"), ...without(LIBRARY) },
      required: ["itemId"],
      ids: ["itemId"],
      write: async (repo, args) => {
        const current = await repo.getLibraryItem(args.raw.itemId as string);
        if (!current) return NOT_FOUND;
        const stored = {
          categoryIds: current.categories.map((link) => link.categoryId).join(","),
          level: text(current.level),
          bodyZones: current.bodyZones.join(", "),
          conditions: current.conditions.join(", "),
          whenToUseMd: text(current.whenToUseMd),
        };
        return savedOutcome(await updateLibraryItem(repo, libraryRaw(merge(stored, args, keys(LIBRARY))), current.id), () => "Elemento de la biblioteca actualizado");
      },
      describe: async (args) => {
        const current = await content.getLibraryItem(args.raw.itemId as string);
        return current && `Editar «${current.video.title}» de la biblioteca: ${changes(args, keys(LIBRARY))}`;
      },
    }),
    defineTool({
      name: "create_library_category",
      description: "Creates a video library category; it goes last. Names are unique ignoring case.",
      kind: "draft",
      properties: { name: str("Category name") },
      required: ["name"],
      run: async (args) => savedOutcome(await saveLibraryCategory(content, pick(args, ["name"])), () => `Categoría «${text(args.raw.name)}» creada`),
    }),
    liveTool({
      name: "rename_library_category",
      description: "Renames a video library category. Students see it live, so it proposes the change and waits for the coach's confirmation.",
      properties: { categoryId: id("Library category id"), name: str("New category name") },
      required: ["categoryId", "name"],
      ids: ["categoryId"],
      write: async (repo, args) => {
        const current = (await repo.listLibraryCategories()).find((category) => category.id === args.raw.categoryId);
        if (!current) return NOT_FOUND;
        return savedOutcome(await saveLibraryCategory(repo, pick(args, ["name"]), current.id), () => "Categoría renombrada");
      },
      describe: async (args) => {
        const current = (await content.listLibraryCategories()).find((category) => category.id === args.raw.categoryId);
        return current ? `Renombrar la categoría «${current.name}» de la biblioteca a «${text(args.raw.name)}»` : null;
      },
    }),
  ];
}
