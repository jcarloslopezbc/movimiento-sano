import { daysBetween } from "../domain/dates";
import type { WeekPoint } from "../domain/records";

// Geometry of the load chart (odd/tasks/e8-progress.md S3): pure, so the SVG is only drawing.
export const CHART = { width: 320, height: 180, left: 40, right: 14, top: 14, bottom: 30 } as const;

const WEEKS = 8;
const DAY_LABEL = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", timeZone: "UTC" });

export function formatKg(value: number): string {
  return new Intl.NumberFormat("es-MX", { maximumFractionDigits: 2 }).format(value);
}

export function shortDate(date: string): string {
  return DAY_LABEL.format(new Date(`${date}T00:00:00Z`)).replace(".", "");
}

export type ChartDot = { x: number; y: number; label: string; weightKg: number };

export function chartGeometry(points: WeekPoint[], today: string) {
  const innerWidth = CHART.width - CHART.left - CHART.right;
  const innerHeight = CHART.height - CHART.top - CHART.bottom;
  const weights = points.map((point) => point.weightKg);
  const low = Math.max(0, Math.floor((Math.min(...weights) * 0.8) / 5) * 5);
  let high = Math.ceil(Math.max(...weights) / 5) * 5;
  if (high <= low) high = low + 5;
  // Four whole-kilogram steps at least.
  const step = Math.max(1, Math.ceil((high - low) / 3));
  high = low + step * 3;
  const y = (kg: number) => CHART.top + innerHeight - ((kg - low) / (high - low)) * innerHeight;
  const ticks = [0, 1, 2, 3].map((index) => ({ value: low + step * index, y: y(low + step * index) }));

  const dots: ChartDot[] = points.map((point) => {
    const weeksAgo = Math.min(WEEKS - 1, Math.max(0, Math.floor(daysBetween(point.weekEnd, today) / 7)));
    return {
      x: CHART.left + ((WEEKS - 1 - weeksAgo) / (WEEKS - 1)) * innerWidth,
      y: y(point.weightKg),
      label: point.weekEnd === today ? "Hoy" : shortDate(point.weekEnd),
      weightKg: point.weightKg,
    };
  });
  const base = CHART.top + innerHeight;
  const line = dots.length > 1 ? dots.map((dot, index) => `${index === 0 ? "M" : "L"}${dot.x.toFixed(1)} ${dot.y.toFixed(1)}`).join(" ") : "";
  const area = dots.length > 1 ? `${line} L${dots.at(-1)!.x.toFixed(1)} ${base} L${dots[0]!.x.toFixed(1)} ${base} Z` : "";
  return { ticks, dots, line, area, base };
}
