"use client";

import { useId, useState } from "react";
import ReactMarkdown from "react-markdown";

import { Input } from "@/shared/ui/primitives/input";
import { Label } from "@/shared/ui/primitives/label";

import type { FormState } from "./form-state";

// Form fields of the CMS. Each shows its own error (aria-invalid + aria-describedby) and, after a
// failed save, the value the coach typed (React resets forms after an action).

type FieldProps = {
  name: string;
  label: string;
  state: FormState;
  defaultValue?: string | number | null;
  hint?: string;
};

function valueOf(state: FormState, name: string, fallback: string | number | null | undefined): string {
  return state.values?.[name] ?? (fallback === null || fallback === undefined ? "" : String(fallback));
}

function FieldMessage({ id, error, hint }: { id: string; error?: string; hint?: string }) {
  if (error) {
    return (
      <p id={id} className="text-sm font-semibold text-destructive">
        {error}
      </p>
    );
  }
  return hint ? (
    <p id={id} className="text-sm text-muted-foreground">
      {hint}
    </p>
  ) : null;
}

export function TextField({
  name,
  label,
  state,
  defaultValue,
  hint,
  inputMode,
  required,
}: FieldProps & { inputMode?: "numeric" | "decimal"; required?: boolean }) {
  const id = useId();
  const error = state.fieldErrors?.[name];
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        name={name}
        inputMode={inputMode}
        required={required}
        defaultValue={valueOf(state, name, defaultValue)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || hint ? `${id}-message` : undefined}
      />
      <FieldMessage id={`${id}-message`} error={error} hint={hint} />
    </div>
  );
}

export function SelectField({
  name,
  label,
  state,
  defaultValue,
  options,
  emptyLabel = "Elige…",
}: FieldProps & { options: ReadonlyArray<{ value: string; label: string }>; emptyLabel?: string }) {
  const id = useId();
  const error = state.fieldErrors?.[name];
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      {/* Keyed by the value to show: React ignores a new defaultValue on a mounted select, so after
          a failed save the form reset would fall back to the first value it rendered. */}
      <select
        key={valueOf(state, name, defaultValue)}
        id={id}
        name={name}
        defaultValue={valueOf(state, name, defaultValue)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-message` : undefined}
        className="h-11 rounded-lg border border-input bg-card px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive"
      >
        <option value="">{emptyLabel}</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <FieldMessage id={`${id}-message`} error={error} />
    </div>
  );
}

export function CheckboxField({ name, label, state, defaultValue }: FieldProps) {
  const id = useId();
  const typed = state.values?.[name];
  const checked = typed === undefined ? Boolean(defaultValue) : typed === "on";
  return (
    <div className="flex items-center gap-3">
      <input id={id} type="checkbox" name={name} defaultChecked={checked} className="size-5 accent-primary" />
      <Label htmlFor={id}>{label}</Label>
    </div>
  );
}

// Markdown copy: a textarea and a preview tab that renders it as the student will read it.
// react-markdown renders no raw HTML, so pasted markup stays text.
export function MarkdownField({ name, label, state, defaultValue, hint }: FieldProps) {
  const id = useId();
  const error = state.fieldErrors?.[name];
  const [text, setText] = useState(() => valueOf(state, name, defaultValue));
  const [preview, setPreview] = useState(false);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor={id}>{label}</Label>
        <div role="group" aria-label={`Modo de ${label}`} className="flex gap-1 text-sm">
          <button
            type="button"
            aria-pressed={!preview}
            onClick={() => setPreview(false)}
            className="rounded-full px-3 py-1 aria-pressed:bg-muted aria-pressed:font-semibold"
          >
            Escribir
          </button>
          <button
            type="button"
            aria-pressed={preview}
            onClick={() => setPreview(true)}
            className="rounded-full px-3 py-1 aria-pressed:bg-muted aria-pressed:font-semibold"
          >
            Vista previa
          </button>
        </div>
      </div>
      <textarea
        id={id}
        name={name}
        value={text}
        onChange={(event) => setText(event.target.value)}
        hidden={preview}
        rows={6}
        aria-invalid={error ? true : undefined}
        aria-describedby={`${id}-message`}
        className="rounded-lg border border-input bg-card px-3.5 py-2 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive"
      />
      {preview ? (
        <div
          data-testid={`${name}-preview`}
          className="min-h-24 rounded-lg border border-dashed border-input px-3.5 py-2 [&_a]:underline [&_h2]:font-bold [&_li]:ml-5 [&_ol]:list-decimal [&_strong]:font-bold [&_ul]:list-disc"
        >
          {text.trim() ? <ReactMarkdown>{text}</ReactMarkdown> : <p className="text-muted-foreground">Sin texto.</p>}
        </div>
      ) : null}
      <FieldMessage
        id={`${id}-message`}
        error={error}
        hint={hint ?? "Markdown: **negritas**, *cursivas*, listas con - y líneas en blanco entre párrafos."}
      />
    </div>
  );
}

export function FormMessage({ state }: { state: FormState }) {
  if (!state.message) return null;
  return (
    <p
      role={state.status === "error" ? "alert" : "status"}
      className={state.status === "error" ? "text-sm font-semibold text-destructive" : "text-sm text-muted-foreground"}
    >
      {state.message}
    </p>
  );
}
