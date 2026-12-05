"use client";

import { useId, useState } from "react";

import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/primitives/card";

import type { ExerciseSeries, PersonalRecord } from "../domain/records";
import { CHART, chartGeometry, formatKg, shortDate } from "./chart-geometry";

type Props = { series: ExerciseSeries[]; records: PersonalRecord[]; today: string };

const DATE = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

function Chart({ series, today }: { series: ExerciseSeries; today: string }) {
  const { ticks, dots, line, area, base } = chartGeometry(series.points, today);
  const summary = `Carga máxima semanal de ${series.exerciseName}: ${series.points.map((point) => `${formatKg(point.weightKg)} kg la semana del ${shortDate(point.weekStart)} al ${shortDate(point.weekEnd)}`).join("; ")}.`;
  return (
    <>
      <svg viewBox={`0 0 ${CHART.width} ${CHART.height}`} role="img" aria-label={summary} className="h-auto w-full">
        {ticks.map((tick) => (
          <g key={tick.value}>
            <line x1={CHART.left} x2={CHART.width - CHART.right} y1={tick.y} y2={tick.y} stroke="#e5e7eb" strokeWidth="1" />
            <text x={CHART.left - 6} y={tick.y + 4} textAnchor="end" fontSize="10" fill="#5b6270">
              {tick.value} kg
            </text>
          </g>
        ))}
        {area && <path d={area} fill="#e6003d" fillOpacity="0.08" />}
        {line && <path d={line} fill="none" stroke="#e6003d" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />}
        {dots.map((dot) => (
          <g key={`${dot.label}-${dot.x}`}>
            <circle cx={dot.x} cy={dot.y} r="4.5" fill="#e6003d" stroke="#ffffff" strokeWidth="2" />
            <text x={dot.x} y={base + 16} textAnchor="middle" fontSize="10" fill="#5b6270">
              {dot.label}
            </text>
          </g>
        ))}
      </svg>
      <table className="sr-only">
        <caption>Carga máxima por semana</caption>
        <thead>
          <tr>
            <th scope="col">Semana</th>
            <th scope="col">Peso máximo</th>
          </tr>
        </thead>
        <tbody>
          {series.points.map((point) => (
            <tr key={point.weekStart}>
              <th scope="row">
                Del {shortDate(point.weekStart)} al {shortDate(point.weekEnd)}
              </th>
              <td>{formatKg(point.weightKg)} kg</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

// The exercise select drives the chart and the record card (odd/tasks/e8-progress.md S2, S3, S6).
export function LoadChart({ series, records, today }: Props) {
  const selectId = useId();
  const [selected, setSelected] = useState(series[0]?.exerciseId ?? "");

  if (series.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Evolución de carga (últimas 8 semanas)</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-muted-foreground">Aún no registras pesos. Cuando guardes series con peso, aquí verás cómo sube tu carga semana a semana.</p>
        </CardContent>
      </Card>
    );
  }

  const current = series.find((entry) => entry.exerciseId === selected) ?? series[0]!;
  const record = records.find((entry) => entry.exerciseId === current.exerciseId);
  return (
    <>
      <Card role="region" aria-label="Evolución de carga">
        <CardHeader>
          <CardTitle>Evolución de carga (últimas 8 semanas)</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={selectId} className="text-sm font-medium">
              Ejercicio
            </label>
            <select
              id={selectId}
              value={current.exerciseId}
              onChange={(event) => setSelected(event.target.value)}
              className="h-11 w-full rounded-lg border border-input bg-card px-3.5 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              {series.map((entry) => (
                <option key={entry.exerciseId} value={entry.exerciseId}>
                  {entry.exerciseName}
                </option>
              ))}
            </select>
          </div>
          <Chart key={current.exerciseId} series={current} today={today} />
        </CardContent>
      </Card>
      {record && (
        <Card role="region" aria-label="Mejor marca (PR)" className="bg-secondary text-secondary-foreground ring-0">
          <CardContent className="flex flex-col gap-1">
            <p className="text-sm font-medium">Mejor marca (PR)</p>
            <p className="font-display text-3xl font-bold tabular-nums">
              {formatKg(record.weightKg)} kg{record.reps !== null && ` × ${record.reps}`}
            </p>
            <p className="text-sm">
              {record.exerciseName} · {DATE.format(new Date(`${record.achievedOn}T00:00:00Z`))}
            </p>
          </CardContent>
        </Card>
      )}
    </>
  );
}
