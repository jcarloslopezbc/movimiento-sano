# next-week

The student's "next week" button (`odd/tasks/e21-week-by-completion.md` S3-S6). Weeks open when she
decides, not by the calendar; her block and week are stored in the database (`program_position`,
`docs/technical-spec.md` §5.2).

- `application/next-week.ts`: `readNextWeek` (where she is, where she goes, the days of the week she has
  not completed in any version) and `advanceToNextWeek` (counts the missing days on the server, saves the
  week's check-in first when she answered it, then calls `advance_week`; a stale week from another tab
  changes nothing; after the last week of her last bought block she stays, except in a program sold by
  progress, where the same call finishes it: `readNextWeek` returns `finishes`, `advanceToNextWeek`
  saves the check-in, calls `advance_week` (which sets `finished_on`) and answers `finished`;
  odd/tasks/e27-strength-launch.md S7).
- `ui/next-week-card.tsx`: the button on Today: "¡Semana completada!" above the workout once every day
  is done, a secondary button below it before that. `ui/check-in-reminder.tsx` adds, under the done
  card, that the next step includes this week's check-in ("En el siguiente paso haces tu check-in…", or
  "tu cierre del mes" in week 4) while it is unanswered; if it cannot be read the card shows without it.
- `ui/next-week-form.tsx`, `ui/next-week-actions.ts`, `ui/next-week-data.ts`: `/app/siguiente-semana`
  (optional reason when days are missing, the check-in, "Guardar check-in y pasar" / "Pasar sin
  check-in"; "Terminar lo que compraste" with "Terminar" buttons on the last week of a program sold by
  progress). Needs a connection: offline, the link guard shows its notice.
