"use client";

import { useActionState, useState } from "react";
import { BellIcon } from "lucide-react";

import type { ProgramOption } from "@/features/broadcast/application/ports";
import { BROADCAST_LIMITS, textLength } from "@/features/broadcast/domain/broadcast";
import { Button } from "@/shared/ui/primitives/button";
import { Input } from "@/shared/ui/primitives/input";
import { Label } from "@/shared/ui/primitives/label";

import { previewAudienceAction, sendBroadcastAction } from "./actions";
import { IDLE, type BroadcastFormState, type PreviewResult } from "./form-state";

// The message composer (push-notifications T9b: S3): write the notice, pick the audience from real
// data, show how many students it reaches and make the send a two-step, irreversible confirm. The
// cron is the only sender: "Enviar ahora" just leaves the row due for the next sweep.
const AUDIENCES = [
  { value: "all", label: "Todas las alumnas" },
  { value: "program", label: "De un programa" },
  { value: "not_started", label: "Alumnas que aún no inician" },
  { value: "finished", label: "Alumnas que terminaron" },
  { value: "inactive", label: "Sin entrenar hace N días" },
  { value: "membership_expiring", label: "Membresía por vencer" },
  { value: "student", label: "Una alumna" },
] as const;

function counter(value: string, max: number): string {
  return `${textLength(value)}/${max}`;
}

export function Composer({ programs }: { programs: ProgramOption[] }) {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [url, setUrl] = useState("");
  const [kind, setKind] = useState("all");
  const [programId, setProgramId] = useState("");
  const [days, setDays] = useState("");
  const [studentEmail, setStudentEmail] = useState("");
  const [scheduleMode, setScheduleMode] = useState<"now" | "later">("now");
  const [scheduledAt, setScheduledAt] = useState("");
  const [preview, setPreview] = useState<Extract<PreviewResult, { count: number }> | null>(null);
  const [previewError, setPreviewError] = useState("");
  const [previewing, setPreviewing] = useState(false);
  const [confirmed, setConfirmed] = useState(false);

  // The preview is the gate: without a successful count there is nothing to confirm, and every edit
  // of the copy or the audience starts the two steps over.
  function resetPreview() {
    setPreview(null);
    setPreviewError("");
    setConfirmed(false);
  }

  // A saved send unlocks nothing: the gate resets at once, so a second message needs a new preview.
  const [state, action, pending] = useActionState(async (previous: BroadcastFormState, formData: FormData) => {
    const result = await sendBroadcastAction(previous, formData);
    if (result.status === "saved") resetPreview();
    return result;
  }, IDLE);

  async function lookAudience() {
    setPreviewing(true);
    setConfirmed(false);
    try {
      const result = await previewAudienceAction({ kind, programId, days, studentEmail });
      if ("error" in result) {
        setPreview(null);
        setPreviewError(result.error);
      } else {
        setPreview(result);
        setPreviewError("");
      }
    } finally {
      setPreviewing(false);
    }
  }

  const ready = preview !== null && confirmed;

  return (
    <form action={action} aria-label="Nuevo mensaje" className="flex flex-col gap-4 rounded-xl border bg-card p-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor="broadcast-title">Título</Label>
        <Input
          id="broadcast-title"
          name="title"
          value={title}
          onChange={(event) => {
            setTitle(event.target.value);
            resetPreview();
          }}
          maxLength={BROADCAST_LIMITS.titleMax}
          required
          aria-invalid={state.fieldErrors?.title ? true : undefined}
          aria-describedby="broadcast-title-counter"
        />
        <p id="broadcast-title-counter" className="text-xs tabular-nums text-muted-foreground">
          {counter(title, BROADCAST_LIMITS.titleMax)}
        </p>
        {state.fieldErrors?.title ? (
          <p className="text-sm font-semibold text-destructive">{state.fieldErrors.title}</p>
        ) : null}
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="broadcast-body">Mensaje</Label>
        <textarea
          id="broadcast-body"
          name="body"
          value={body}
          onChange={(event) => {
            setBody(event.target.value);
            resetPreview();
          }}
          maxLength={BROADCAST_LIMITS.bodyMax}
          rows={3}
          required
          aria-invalid={state.fieldErrors?.body ? true : undefined}
          aria-describedby="broadcast-body-counter"
          className="rounded-lg border border-input bg-card px-3.5 py-2 text-base outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/25 aria-invalid:border-destructive"
        />
        <p id="broadcast-body-counter" className="text-xs tabular-nums text-muted-foreground">
          {counter(body, BROADCAST_LIMITS.bodyMax)}
        </p>
        {state.fieldErrors?.body ? (
          <p className="text-sm font-semibold text-destructive">{state.fieldErrors.body}</p>
        ) : null}
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="broadcast-url">Enlace (opcional)</Label>
        <Input
          id="broadcast-url"
          name="url"
          value={url}
          onChange={(event) => {
            setUrl(event.target.value);
            resetPreview();
          }}
          placeholder="/app/avisos"
          aria-invalid={state.fieldErrors?.url ? true : undefined}
        />
        <p className="text-sm text-muted-foreground">Ruta dentro de la app que empieza con /app; sin enlace abren sus avisos.</p>
        {state.fieldErrors?.url ? (
          <p className="text-sm font-semibold text-destructive">{state.fieldErrors.url}</p>
        ) : null}
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="broadcast-kind">Para quién</Label>
        <select
          id="broadcast-kind"
          name="kind"
          value={kind}
          onChange={(event) => {
            setKind(event.target.value);
            resetPreview();
          }}
          className="h-11 rounded-lg border border-input bg-card px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/25"
        >
          {AUDIENCES.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        {state.fieldErrors?.audience ? <p className="text-sm font-semibold text-destructive">{state.fieldErrors.audience}</p> : null}
        {kind === "program" ? (
          <div className="flex flex-col gap-2">
            <Label htmlFor="broadcast-program">Programa</Label>
            <select
              id="broadcast-program"
              name="programId"
              value={programId}
              onChange={(event) => {
                setProgramId(event.target.value);
                resetPreview();
              }}
              className="h-11 rounded-lg border border-input bg-card px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/25"
            >
              <option value="">Elige…</option>
              {programs.map((program) => (
                <option key={program.id} value={program.id}>
                  {program.title}
                </option>
              ))}
            </select>
          </div>
        ) : null}
        {kind === "inactive" ? (
          <div className="flex flex-col gap-2">
            <Label htmlFor="broadcast-days">Días sin entrenar (1 a 365)</Label>
            <Input
              id="broadcast-days"
              name="days"
              inputMode="numeric"
              value={days}
              onChange={(event) => {
                setDays(event.target.value);
                resetPreview();
              }}
            />
          </div>
        ) : null}
        {kind === "student" ? (
          <div className="flex flex-col gap-2">
            <Label htmlFor="broadcast-student">Correo de la alumna</Label>
            <Input
              id="broadcast-student"
              name="studentEmail"
              type="email"
              value={studentEmail}
              onChange={(event) => {
                setStudentEmail(event.target.value);
                resetPreview();
              }}
              aria-invalid={state.fieldErrors?.studentEmail ? true : undefined}
            />
            {state.fieldErrors?.studentEmail ? (
              <p className="text-sm font-semibold text-destructive">{state.fieldErrors.studentEmail}</p>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="flex flex-col gap-2">
        <Button type="button" variant="outline" disabled={previewing || pending} onClick={lookAudience}>
          {previewing ? "Contando…" : "Ver audiencia"}
        </Button>
        {previewError ? (
          <p role="alert" className="text-sm font-semibold text-destructive">
            {previewError}
          </p>
        ) : null}
        {preview ? (
          <p role="status" className="text-sm font-semibold">
            Se enviaría a {preview.count} {preview.count === 1 ? "alumna" : "alumnas"} ({preview.label}).
          </p>
        ) : null}
        <div aria-label="Vista previa del aviso" className="flex items-start gap-2 rounded-2xl border bg-muted p-3">
          <BellIcon aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          <div className="min-w-0">
            <p className="truncate font-bold">{title.trim() || "Título del aviso"}</p>
            <p className="text-sm text-muted-foreground">{body.trim() || "El texto que verán en el teléfono."}</p>
          </div>
        </div>
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-bold">¿Cuándo se envía?</legend>
        <label className="flex items-center gap-2">
          <input type="radio" name="scheduleMode" value="now" checked={scheduleMode === "now"} onChange={() => setScheduleMode("now")} />
          Enviar ahora
        </label>
        <label className="flex items-center gap-2">
          <input
            type="radio"
            name="scheduleMode"
            value="later"
            checked={scheduleMode === "later"}
            onChange={() => setScheduleMode("later")}
          />
          Programar
        </label>
        {scheduleMode === "later" ? (
          <div className="flex flex-col gap-2">
            <Label htmlFor="broadcast-scheduled-at">Cuándo (hora de la Ciudad de México)</Label>
            <Input
              id="broadcast-scheduled-at"
              name="scheduledAt"
              type="datetime-local"
              value={scheduledAt}
              onChange={(event) => setScheduledAt(event.target.value)}
              aria-invalid={state.fieldErrors?.scheduledAt ? true : undefined}
            />
            {state.fieldErrors?.scheduledAt ? (
              <p className="text-sm font-semibold text-destructive">{state.fieldErrors.scheduledAt}</p>
            ) : null}
          </div>
        ) : null}
      </fieldset>

      <div className="flex flex-col gap-2">
        <label className="flex items-start gap-3">
          <input
            type="checkbox"
            name="confirm"
            checked={confirmed}
            onChange={(event) => setConfirmed(event.target.checked)}
            disabled={preview === null}
            className="mt-1 size-5 accent-primary"
          />
          <span className="text-sm">
            {preview
              ? `Confirmo que este mensaje se enviará a ${preview.count} ${preview.count === 1 ? "alumna" : "alumnas"} y no se puede deshacer`
              : "Primero haz clic en Ver audiencia: ahí verás a cuántas alumnas llega."}
          </span>
        </label>
        <Button type="submit" disabled={pending || !ready}>
          {pending ? "Programando…" : scheduleMode === "later" ? "Programar mensaje" : "Enviar mensaje"}
        </Button>
        {state.message ? (
          <p
            role={state.status === "error" ? "alert" : "status"}
            className={state.status === "error" ? "text-sm font-semibold text-destructive" : "text-sm text-muted-foreground"}
          >
            {state.message}
          </p>
        ) : null}
      </div>
    </form>
  );
}
