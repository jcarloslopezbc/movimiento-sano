"use client";

import { CheckIcon, CopyIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "@/shared/ui/primitives/button";

// Copies one transfer detail (CLABE, reference) and says so for a moment; 44 px target.
export function CopyButton({ value, label, copiedMessage }: { value: string; label: string; copiedMessage: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setState("copied");
    } catch {
      setState("failed");
    }
    window.setTimeout(() => setState("idle"), 2000);
  }

  return (
    <div className="flex shrink-0 flex-col items-end gap-0.5">
      <Button type="button" variant="outline" size="touch" aria-label={label} onClick={copy} className="text-secondary-foreground">
        {state === "copied" ? <CheckIcon aria-hidden="true" data-icon="inline-start" /> : <CopyIcon aria-hidden="true" data-icon="inline-start" />}
        {state === "copied" ? "Copiado" : "Copiar"}
      </Button>
      <span role="status" className="text-xs text-muted-foreground">
        {state === "copied" ? copiedMessage : state === "failed" ? "No se pudo copiar; cópialo a mano." : ""}
      </span>
    </div>
  );
}
