// Rest timer and tempo cue of the Today screen (odd/tasks/e5-workout-session.md S4).

// Tempo `eccentric-bottom pause-concentric-top pause`, each a number of seconds; the lift may be
// `X` (explosive). Other formats (TUT2) are shown as the coach wrote them.
const TEMPO = /^(\d+)-(\d+)-(\d+|X)-(\d+)$/i;

function pause(seconds: string, where: "abajo" | "arriba"): string {
  return Number(seconds) === 0 ? `Sin pausa ${where}` : `Pausa ${Number(seconds)} s ${where}`;
}

export function describeTempo(tempo: string): string | null {
  const match = TEMPO.exec(tempo.trim());
  if (!match) return null;
  const [, down, bottom, up, top] = match as unknown as [string, string, string, string, string];
  const lift = up.toUpperCase() === "X" ? "Sube explosivo" : `Sube en ${Number(up)} s`;
  return [`Baja en ${Number(down)} s`, pause(bottom, "abajo"), lift, pause(top, "arriba")].join(" · ");
}

// The timer runs on the wall clock, so it stays right while the phone sleeps or the tab is hidden.
export type RestTimer = { endsAt: number };

export function startRest(restSeconds: number, now: number): RestTimer {
  return { endsAt: now + restSeconds * 1000 };
}

export function remainingSeconds(timer: RestTimer, now: number): number {
  return Math.max(0, Math.ceil((timer.endsAt - now) / 1000));
}

export function adjustRest(timer: RestTimer, deltaSeconds: number, now: number): RestTimer {
  return { endsAt: Math.max(now, timer.endsAt + deltaSeconds * 1000) };
}

export function formatClock(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
}
