import type { RecentStudent } from "@/features/alerts/application/read-dashboard";
import type { CoachDashboard } from "@/features/alerts/application/read-dashboard";
import type { StatusTone } from "@/features/alerts/domain/dashboard";
import { Card, CardContent } from "@/shared/ui/primitives/card";

import { ENVIRONMENT_LABELS, LEVEL_LABELS } from "./labels";

const MONEY = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 0 });
const DATE = new Intl.DateTimeFormat("es-MX", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Mexico_City" });
const START_DATE = new Intl.DateTimeFormat("es-MX", { dateStyle: "medium", timeZone: "UTC" });

const TONES: Record<StatusTone, string> = {
  danger: "bg-destructive/10 text-destructive",
  warning: "bg-warning text-warning-foreground",
  muted: "bg-muted text-muted-foreground",
  success: "bg-success text-success-foreground",
};

function Kpi({ label, value, note, tone }: { label: string; value: string; note: string; tone?: "primary" }) {
  return (
    <Card size="sm" className="h-full">
      <CardContent className="flex h-full flex-col justify-between gap-2">
        <h3 className="font-sans text-sm font-bold text-muted-foreground">{label}</h3>
        <p className={`font-display text-4xl font-bold tabular-nums ${tone === "primary" ? "text-primary" : ""}`}>{value}</p>
        <p className="text-sm text-muted-foreground tabular-nums">{note}</p>
      </CardContent>
    </Card>
  );
}

function alertsNote(summary: CoachDashboard["kpis"]["unresolved"]): string {
  if (summary.total === 0) return "Nada pendiente";
  return `${summary.byKind.pain_reported} dolor · ${summary.byKind.high_fatigue_streak} fatiga · ${summary.byKind.inactive} inactividad`;
}

// The four KPI cards of the Stitch dashboard (odd/tasks/e7-check-ins.md S5). The weekly delta is out of scope.
export function KpiCards({ kpis }: { kpis: CoachDashboard["kpis"] }) {
  return (
    <section aria-label="Indicadores principales" className="grid grid-cols-1 items-stretch gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Kpi label="Alumnas activas" value={String(kpis.activeStudents)} note="Con inscripción activa" />
      <Kpi
        label="Adherencia promedio"
        value={kpis.averageAdherence === null ? "—" : `${kpis.averageAdherence}%`}
        note={kpis.averageAdherence === null ? "Sin sesiones prescritas aún" : "Meta ≥ 80%"}
      />
      <Kpi label="Alertas abiertas" value={String(kpis.unresolved.total)} note={alertsNote(kpis.unresolved)} tone={kpis.unresolved.total > 0 ? "primary" : undefined} />
      <Kpi
        label="Transferencias por confirmar"
        value={String(kpis.pendingTransfers.count)}
        note={`${MONEY.format(kpis.pendingTransfers.totalMxn)} MXN pendientes`}
      />
    </section>
  );
}

function place(student: RecentStudent): string {
  if (student.notStarted) return `Empieza el ${START_DATE.format(new Date(`${student.startsOn}T00:00:00Z`))}`;
  return student.blockPosition === null ? "Aún sin bloque" : `Bloque ${student.blockPosition} · Sem ${student.week}`;
}

function profile(student: RecentStudent): string {
  const parts = [student.environment && ENVIRONMENT_LABELS[student.environment], student.level && LEVEL_LABELS[student.level]].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : student.programTitle;
}

export function RecentStudents({ students }: { students: RecentStudent[] }) {
  if (students.length === 0) return <p className="text-muted-foreground">Todavía no hay alumnas con inscripción activa.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left">
        <caption className="sr-only">Alumnas recientes</caption>
        <thead>
          <tr className="border-b border-border text-sm text-muted-foreground">
            <th scope="col" className="py-2.5 pr-4 font-bold">Alumna</th>
            <th scope="col" className="px-4 py-2.5 font-bold">Programa / Bloque</th>
            <th scope="col" className="px-4 py-2.5 font-bold">Última sesión</th>
            <th scope="col" className="px-4 py-2.5 font-bold">Adherencia</th>
            <th scope="col" className="py-2.5 pl-4 font-bold">Estado</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {students.map((student) => (
            <tr key={student.userId}>
              <th scope="row" className="py-3 pr-4 font-normal">
                <span className="block font-display font-bold break-all">{student.student}</span>
                <span className="block text-sm text-muted-foreground">{profile(student)}</span>
              </th>
              <td className="px-4 py-3">{place(student)}</td>
              <td className="px-4 py-3 text-muted-foreground tabular-nums">{student.lastSessionAt ? DATE.format(new Date(student.lastSessionAt)) : "Sin sesiones"}</td>
              <td className="px-4 py-3 font-bold tabular-nums">{student.adherence === null ? "—" : `${student.adherence}%`}</td>
              <td className="py-3 pl-4">
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONES[student.status.tone]}`}>{student.status.label}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
