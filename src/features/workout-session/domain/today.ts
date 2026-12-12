// Where a student is in her program today (odd/tasks/e5-workout-session.md S2, spec §5.2-§5.3).
// Mirrors the database's drip (`enrollment_current_block` and `block_unlocked`): 28-day blocks
// counted from her first block bought, shifted by the coach's `unlock_offset`, never past her last
// block bought nor the program's last block. The week inside the block comes from the days since the start.

export type EnrollmentClock = {
  startsOn: string; // YYYY-MM-DD
  unlockOffset: number;
  blockFrom: number | null; // null with blockTo null = the whole program
  blockTo: number | null;
  // Blocks the program has (the database's `program_block_count`); the drip never goes past it.
  // Left out only by callers that cannot read it: the drip then has no program ceiling.
  blockCount?: number;
};

export type Position = { blockPosition: number; weekInBlock: number };

const DAYS_PER_BLOCK = 28;
const DAYS_PER_WEEK = 7;
const WEEKS_PER_BLOCK = 4;

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

// `today` is the date in Mexico City (the database's `access_today()`), YYYY-MM-DD.
export function currentPosition(enrollment: EnrollmentClock, today: string): Position | null {
  // A program with no blocks yet has no last block: she still reaches block 1, so the onboarding and
  // "Tu rutina se está preparando" show instead of "not started".
  const lastBlock = enrollment.blockCount || Number.POSITIVE_INFINITY;
  const days = daysBetween(enrollment.startsOn, today);
  if (days < 0) return null;
  const rawDrip = Math.floor(days / DAYS_PER_BLOCK) + 1 + enrollment.unlockOffset;
  const drip = Math.min(Math.max(rawDrip, 0), lastBlock);
  if (drip === 0) return null;
  const first = enrollment.blockFrom ?? 1;
  const last = Math.min(enrollment.blockTo ?? lastBlock, lastBlock);
  const reached = first + drip - 1;
  if (reached > last || rawDrip > drip) {
    return { blockPosition: Math.min(reached, last), weekInBlock: WEEKS_PER_BLOCK };
  }
  return { blockPosition: reached, weekInBlock: Math.floor((days % DAYS_PER_BLOCK) / DAYS_PER_WEEK) + 1 };
}

// Week of the routine the block uses: block weeks 1-4 are routine weeks offset+1..offset+4.
export function routineWeek(weekOffset: number, weekInBlock: number): number {
  return weekOffset + weekInBlock;
}

// The first day of the week she has not completed yet; the last day once all are done.
export function nextDayIndex(dayIndexes: number[], completed: number[]): number | null {
  const ordered = [...dayIndexes].sort((a, b) => a - b);
  if (ordered.length === 0) return null;
  return ordered.find((index) => !completed.includes(index)) ?? ordered[ordered.length - 1]!;
}

// The last day of her program week that holds `today` (odd/tasks/e20-offline-today.md S2): weeks are
// 7-day windows counted from the day she started. Dates are YYYY-MM-DD in Mexico City.
export function programWeekEndsOn(startsOn: string, today: string): string {
  const daysLeft = DAYS_PER_WEEK - 1 - (((daysBetween(startsOn, today) % DAYS_PER_WEEK) + DAYS_PER_WEEK) % DAYS_PER_WEEK);
  return addDays(today, daysLeft);
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

// Today's date in Mexico City, like the database's `access_today()`.
export function accessToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}
