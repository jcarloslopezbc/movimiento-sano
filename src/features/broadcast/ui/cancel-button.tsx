"use client";

import { useState, useTransition } from "react";

import { Button } from "@/shared/ui/primitives/button";

import { cancelBroadcastAction } from "./actions";

// The cancel of a scheduled broadcast (push-notifications T9b: S3): the one edit the panel does,
// through cancel_broadcast, and only while the row is still scheduled.
export function CancelBroadcastButton({ id }: { id: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  return (
    <div className="flex items-center gap-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={pending}
        onClick={() => {
          if (!window.confirm("¿Cancelar este mensaje programado?")) return;
          setError("");
          start(async () => {
            const result = await cancelBroadcastAction(id);
            if (result.status === "error") setError(result.message);
          });
        }}
      >
        {pending ? "Cancelando…" : "Cancelar"}
      </Button>
      {error ? (
        <p role="alert" className="text-sm font-semibold text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
