// "Mis programas" of the Programas tab: what she bought by one-time payment, one line of state per program.
// Pure, no I/O. UI copy is neutral Spanish; identifiers stay in English.

import { finishedTitle } from "@/features/workout-session/domain/finished";
import type { FinishedProgram } from "@/features/workout-session/domain/workout";
import { formatLongDate } from "@/shared/domain/long-date";

import type { AccessMode, StorefrontProgram } from "./storefront";

// One enrollment row of hers (membership ones excluded by the repository).
export type EnrollmentRow = { id: string; programId: string; startsOn: string; endsOn: string | null; finishedOn: string | null };

export type EnrollmentSummary = {
  // One of her enrollments is in force today.
  active: boolean;
  // The earliest start of the purchases still ahead.
  waitingFrom: string | null;
  // The latest end of the enrollments in force; null when one of them has no end.
  accessUntil: string | null;
  // The enrollments in force, to look up the one that holds her position.
  currentIds: string[];
  finishedIds: string[];
};

// Groups her enrollments by program as of `today` (YYYY-MM-DD, Mexico City). Expired ones count for nothing.
export function summarizeEnrollments(rows: readonly EnrollmentRow[], today: string): Map<string, EnrollmentSummary> {
  const summaries = new Map<string, EnrollmentSummary>();
  for (const row of rows) {
    if (row.endsOn !== null && row.endsOn < today) continue;
    const summary = summaries.get(row.programId) ?? { active: false, waitingFrom: null, accessUntil: null, currentIds: [], finishedIds: [] };
    if (row.startsOn > today) {
      if (summary.waitingFrom === null || row.startsOn < summary.waitingFrom) summary.waitingFrom = row.startsOn;
    } else {
      const first = summary.currentIds.length === 0;
      summary.active = true;
      summary.currentIds.push(row.id);
      if (row.finishedOn !== null) summary.finishedIds.push(row.id);
      if (first) summary.accessUntil = row.endsOn;
      else if (summary.accessUntil !== null) summary.accessUntil = row.endsOn === null ? null : row.endsOn > summary.accessUntil ? row.endsOn : summary.accessUntil;
    }
    summaries.set(row.programId, summary);
  }
  return summaries;
}

export type MyProgramFacts = {
  programId: string;
  title: string;
  accessMode: AccessMode;
  // The program has offers on sale, and the first block she can still buy (null when nothing is left).
  hasOffers: boolean;
  nextBlock: number | null;
  active: boolean;
  waitingFrom: string | null;
  accessUntil: string | null;
  // Her position (`program_position`), null when she has none.
  position: { blockPosition: number; weekInBlock: number } | null;
  // What she finished, for a progress program whose enrollment is closed; null otherwise.
  finished: FinishedProgram | null;
};

export type MyProgramView = { programId: string; title: string; status: string; canContinue: boolean; buyNext: boolean };

export function presentMyProgram(facts: MyProgramFacts): MyProgramView {
  const base = { programId: facts.programId, title: facts.title };
  if (!facts.active) return { ...base, status: facts.waitingFrom ? `Empieza el ${formatLongDate(facts.waitingFrom)}` : "Tu compra empieza pronto", canContinue: false, buyNext: false };
  const buyNext = facts.accessMode === "progress" && facts.hasOffers && facts.nextBlock !== null;
  if (facts.finished) {
    const status = facts.finished.scope === "program" ? "Terminaste el programa" : finishedTitle(facts.finished, facts.title);
    return { ...base, status, canContinue: true, buyNext };
  }
  if (facts.accessMode === "months" && facts.accessUntil) return { ...base, status: `Acceso hasta el ${formatLongDate(facts.accessUntil)}`, canContinue: true, buyNext };
  const status = facts.position ? `Bloque ${facts.position.blockPosition} · Semana ${facts.position.weekInBlock}` : "Listo para empezar";
  return { ...base, status, canContinue: true, buyNext };
}

// "Programas disponibles": programs on sale she has not bought (the ones in "Mis programas" are left out).
export function availablePrograms(programs: readonly StorefrontProgram[], mine: ReadonlySet<string>): StorefrontProgram[] {
  return programs.filter((program) => program.offers.length > 0 && !mine.has(program.id));
}
