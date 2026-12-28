// The program as a full syllabus (odd/tasks/program-syllabus.md S2, S3): every block numbered with
// its weeks, like a course outline, each with a state that says where she is and what comes next.
// Pure, no I/O. It never carries locked or unpublished content: a week theme travels only when the
// week is readable (published and unlocked), so locked weeks and previews always carry none.

import type { PreviewBlock } from "./storefront";

// One of the four syllabus states, shared by blocks and weeks (S3).
export type SyllabusState = "current" | "available" | "upcoming" | "locked";

// es-MX label of a state (S3: En curso · Disponible · Próximamente · Bloqueado).
export function syllabusStateLabel(state: SyllabusState): string {
  switch (state) {
    case "current":
      return "En curso";
    case "available":
      return "Disponible";
    case "upcoming":
      return "Próximamente";
    case "locked":
      return "Bloqueado";
  }
}

// Key of a week of the program in the theme map: block 2, week 3 -> "2:3".
export function themeKey(blockPosition: number, week: number): string {
  return `${blockPosition}:${week}`;
}

export type SyllabusWeek = { position: number; state: SyllabusState; focusMd: string | null };
export type SyllabusBlock = { position: number; title: string; state: SyllabusState; weeks: SyllabusWeek[] };
export type Syllabus = {
  blocks: SyllabusBlock[];
  // The block she is in right now, for the default-open one; null before she starts.
  currentBlockPosition: number | null;
};

// Where she stands (`MyProgramFacts.position`, from `program_position`); null when she has none.
export type SyllabusPosition = { blockPosition: number; weekInBlock: number };

// One block as `program_outline` answers it.
export type SyllabusBlockSource = { position: number; title: string; purchased: boolean; unlocked: boolean };

// What the repository reads for a program she is enrolled in. `themes` carries the week themes she
// may read (`weeks.focus_md` of unlocked blocks), keyed by `themeKey`.
export type SyllabusInput = {
  weeksPerBlock: number;
  blocks: readonly SyllabusBlockSource[];
  // Weeks `program_unpublished_weeks` reports as not published yet.
  unpublishedWeeks: readonly { blockPosition: number; week: number }[];
  themes: Readonly<Record<string, string>>;
  position: SyllabusPosition | null;
};

// The syllabus of a program she is enrolled in. The current block and week win over everything;
// an unpublished week is Próximamente even inside the block she has unlocked.
export function buildSyllabus(input: SyllabusInput): Syllabus {
  const unpublished = new Set(input.unpublishedWeeks.map((week) => themeKey(week.blockPosition, week.week)));
  const blocks = [...input.blocks]
    .sort((a, b) => a.position - b.position)
    .map((block): SyllabusBlock => {
      const state: SyllabusState =
        input.position?.blockPosition === block.position
          ? "current"
          : !block.purchased
            ? "locked"
            : !block.unlocked
              ? "upcoming"
              : "available";
      const weeks = Array.from({ length: Math.max(0, input.weeksPerBlock) }, (_, index): SyllabusWeek => {
        const week = index + 1;
        const weekState: SyllabusState =
          state === "locked"
            ? "locked"
            : input.position?.blockPosition === block.position && input.position.weekInBlock === week
              ? "current"
              : state === "upcoming" || unpublished.has(themeKey(block.position, week))
                ? "upcoming"
                : "available";
        // She may read the theme only of a week that is published and unlocked.
        const focusMd = weekState === "current" || weekState === "available" ? (input.themes[themeKey(block.position, week)] ?? null) : null;
        return { position: week, state: weekState, focusMd };
      });
      return { position: block.position, title: block.title, state, weeks };
    });
  return { blocks, currentBlockPosition: input.position?.blockPosition ?? null };
}

// The syllabus of a program she has not bought (or a pre-sale still waiting): the storefront's
// locked breakdown, everything Bloqueado. An unpublished week says Próximamente instead of its
// days, and no theme ever travels (the preview carries names only, S6).
export function buildPreviewSyllabus(preview: readonly PreviewBlock[]): Syllabus {
  return {
    blocks: preview.map((block): SyllabusBlock => {
      return {
        position: block.position,
        title: block.title,
        state: "locked",
        weeks: block.weeks.map((week) => ({ position: week.position, state: week.published ? "locked" : "upcoming", focusMd: null })),
      };
    }),
    currentBlockPosition: null,
  };
}
