import { ALERT_KINDS, isUnresolved } from "@/features/alerts/domain/alerts";
import { formatSetsScheme } from "@/features/program/domain/day-exercise";

import type { AssistantTool } from "../application/ports";
import type { AssistantToolDeps } from "./build-assistant-tools";
import { defineTool, error, id, ok, oneOf, requireIds } from "./kit";

// Queries (S5). Each one reads through the same repositories as the admin screens and returns
// only what those screens show; nothing from the onboarding health answers (S8).
export function readTools({ content, alerts, dashboard, today }: AssistantToolDeps): AssistantTool[] {
  return [
    defineTool({
      name: "list_programs",
      description: "Lists every program with its id, slug, kind, duration and whether it is published.",
      kind: "read",
      properties: {},
      run: async () =>
        ok(
          (await content.listPrograms()).map((program) => ({
            id: program.id,
            slug: program.slug,
            title: program.title,
            durationWeeks: program.durationWeeks,
            monthsPerPeriod: program.monthsPerPeriod,
            weeksPerBlock: program.weeksPerBlock,
            isPublished: program.isPublished,
          })),
        ),
    }),
    defineTool({
      name: "get_program",
      description: "Gets one program with its blocks (position, title, goal, RPE/RIR targets, progression rule) and their weeks.",
      kind: "read",
      properties: { programId: id("Program id") },
      required: ["programId"],
      run: async (args) => {
        const invalid = requireIds(args, ["programId"]);
        if (invalid) return error(invalid);
        const outline = await content.getProgramOutline(args.raw.programId as string);
        return outline ? ok(outline) : error("Program not found.");
      },
    }),
    defineTool({
      name: "list_routines",
      description: "Lists the routines of a program (environment, level or null for every level, covered weeks) with their days and the blocks mapped to them.",
      kind: "read",
      properties: { programId: id("Program id") },
      required: ["programId"],
      run: async (args) => {
        const invalid = requireIds(args, ["programId"]);
        if (invalid) return error(invalid);
        const templates = await content.listTemplates(args.raw.programId as string);
        return ok(
          templates.map((template) => ({
            id: template.id,
            title: template.title,
            environment: template.environment,
            level: template.level,
            coverWeeks: template.coverWeeks,
            progressionMd: template.progressionMd,
            days: template.days.map(({ id: dayId, title, weekFrom, weekTo, dayIndex }) => ({ id: dayId, title, weekFrom, weekTo, dayIndex })),
            blocks: template.blocks,
          })),
        );
      },
    }),
    defineTool({
      name: "list_day_exercises",
      description: "Lists the exercises of a routine day in order, with sets scheme, rest, tempo and intensity.",
      kind: "read",
      properties: { dayId: id("Routine day id") },
      required: ["dayId"],
      run: async (args) => {
        const invalid = requireIds(args, ["dayId"]);
        if (invalid) return error(invalid);
        const rows = await content.listDayExercises(args.raw.dayId as string);
        return ok(rows.map((row) => ({ ...row, setsScheme: formatSetsScheme(row.setsScheme) })));
      },
    }),
    defineTool({
      name: "list_exercises",
      description: "Lists the exercise catalog (name, cues, muscle groups, equipment).",
      kind: "read",
      properties: {},
      run: async () =>
        ok(
          (await content.listExercises()).map(({ id: exerciseId, name, cuesMd, muscleGroups, equipment }) => ({
            id: exerciseId,
            name,
            cuesMd,
            muscleGroups,
            equipment,
          })),
        ),
    }),
    defineTool({
      name: "list_library_categories",
      description: "Lists the video library categories in the coach's order (id, name, position).",
      kind: "read",
      properties: {},
      run: async () => ok((await content.listLibraryCategories()).map(({ id: categoryId, name, position }) => ({ id: categoryId, name, position }))),
    }),
    defineTool({
      name: "list_library_items",
      description: "Lists the video library items (category ids, level, body zones, conditions, when to use) with their video title.",
      kind: "read",
      properties: {},
      run: async () =>
        ok(
          (await content.listLibraryItems()).map((item) => ({
            id: item.id,
            categoryIds: item.categories.map((link) => link.categoryId),
            level: item.level,
            bodyZones: item.bodyZones,
            conditions: item.conditions,
            whenToUseMd: item.whenToUseMd,
            videoTitle: item.video.title,
          })),
        ),
    }),
    defineTool({
      name: "list_offers",
      description: "Lists the sale offers of a program with their prices in MXN, periods, access months and whether they are active.",
      kind: "read",
      properties: { programId: id("Program id") },
      required: ["programId"],
      run: async (args) => {
        const invalid = requireIds(args, ["programId"]);
        if (invalid) return error(invalid);
        return ok(await content.listOffers(args.raw.programId as string));
      },
    }),
    defineTool({
      name: "list_open_alerts",
      description: "Lists the coach alerts that are not resolved: kind, student and when it was raised.",
      kind: "read",
      properties: { kind: oneOf(ALERT_KINDS, "Only this kind of alert (optional)") },
      run: async (args) => {
        const kind = args.raw.kind;
        const records = (await alerts.list()).filter((alert) => isUnresolved(alert.status) && (!kind || alert.kind === kind));
        // Only what the inbox lists: no payload, check-in notes or coach notes (S8).
        return ok(records.map((alert) => ({ id: alert.id, kind: alert.kind, status: alert.status, student: alert.student, createdAt: alert.createdAt })));
      },
    }),
    defineTool({
      name: "get_pending_transfers_summary",
      description: "How many bank transfers wait for the coach and their total in MXN. Confirming them is done in the Pagos screen.",
      kind: "read",
      properties: {},
      run: async () => ok(await dashboard.pendingTransfers()),
    }),
    defineTool({
      name: "get_active_students_summary",
      description: "How many students have an active enrollment (including programs that have not started yet), in total and per program.",
      kind: "read",
      properties: {},
      run: async () => {
        const students = await dashboard.activeStudents(today());
        const counts = new Map<string, number>();
        for (const student of students) counts.set(student.programTitle, (counts.get(student.programTitle) ?? 0) + 1);
        return ok({ total: students.length, byProgram: [...counts].map(([programTitle, count]) => ({ programTitle, students: count })) });
      },
    }),
  ];
}

