"use client";

import { useActionState, useId } from "react";

import { FormMessage } from "@/features/coach-admin/ui/fields";
import { IDLE } from "@/features/coach-admin/ui/form-state";
import { Button } from "@/shared/ui/primitives/button";
import { Label } from "@/shared/ui/primitives/label";

import { answerReviewAction } from "./review-answer-actions";

// The coach's written answer to one review (S1).
export function ReviewAnswerForm({ reviewId, exercise }: { reviewId: string; exercise: string }) {
  const [state, action, pending] = useActionState(answerReviewAction, IDLE);
  const id = useId();
  const error = state.fieldErrors?.answer;
  return (
    <form action={action} className="flex flex-col gap-2" aria-label={`Responder: ${exercise}`}>
      <input type="hidden" name="reviewId" value={reviewId} />
      <Label htmlFor={id}>Tu respuesta</Label>
      <textarea
        id={id}
        name="answer"
        rows={5}
        maxLength={4000}
        defaultValue={state.values?.answer ?? ""}
        aria-invalid={error ? true : undefined}
        className="rounded-lg border border-input bg-card px-3.5 py-2 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive"
      />
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <FormMessage state={state} />
      <Button type="submit" disabled={pending} className="self-start">
        {pending ? "Enviando…" : "Enviar respuesta"}
      </Button>
    </form>
  );
}
