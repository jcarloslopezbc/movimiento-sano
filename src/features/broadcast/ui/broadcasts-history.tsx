import type { BroadcastRow } from "@/features/broadcast/application/ports";
import { audienceLabel, formatBroadcastDate, type AudienceNames } from "@/features/broadcast/domain/broadcast";
import { Badge } from "@/shared/ui/primitives/badge";

import { CancelBroadcastButton } from "./cancel-button";

// The history of the dashboard messages (push-notifications T9b: S3): what was written, to whom and
// where it stands. Only a scheduled row can still be cancelled; sent and cancelled rows just record.
const STATUS_LABELS = {
  scheduled: "Programado",
  sent: "Enviado",
  cancelled: "Cancelado",
} as const;

const STATUS_VARIANTS = {
  scheduled: "warning",
  sent: "success",
  cancelled: "muted",
} as const;

const SNIPPET = 100;

function snippet(body: string): string {
  return body.length <= SNIPPET ? body : `${body.slice(0, SNIPPET)}…`;
}

export function BroadcastsHistory({ rows, names }: { rows: BroadcastRow[]; names: AudienceNames }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-xl font-bold">Historial</h2>
      {rows.length === 0 ? (
        <p className="text-muted-foreground">Aún no hay mensajes.</p>
      ) : (
        <ul aria-label="Historial de mensajes" className="flex flex-col gap-3">
          {rows.map((row) => (
            <li key={row.id} className="flex flex-col gap-1 rounded-xl border bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <p className="font-bold">{row.title}</p>
                <Badge variant={STATUS_VARIANTS[row.status]}>{STATUS_LABELS[row.status]}</Badge>
              </div>
              <p className="text-sm text-muted-foreground">{snippet(row.body)}</p>
              <p className="text-sm">{audienceLabel(row.audience, names)}</p>
              <p className="text-sm text-muted-foreground">
                {formatBroadcastDate(row.scheduledAt)}
                {row.status === "sent" && row.recipientsCount !== null
                  ? ` · ${row.recipientsCount} ${row.recipientsCount === 1 ? "alumna" : "alumnas"}`
                  : ""}
              </p>
              {row.status === "scheduled" ? <CancelBroadcastButton id={row.id} /> : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
