"use client";

import { CircleHelpIcon } from "lucide-react";

import { Button } from "@/shared/ui/primitives/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/shared/ui/primitives/dialog";

import { CONCEPTS } from "../domain/concepts";

// Basic concepts help (odd/tasks/e14-wix-parity.md S5): RIR, RPE and tempo, from the coach's PDF.
export function ConceptsDialog() {
  return (
    <Dialog>
      <DialogTrigger render={<Button type="button" variant="ghost" size="touch" className="self-start" />}>
        <CircleHelpIcon aria-hidden="true" data-icon="inline-start" />
        ¿Qué es RPE, RIR y tempo?
      </DialogTrigger>
      <DialogContent closeLabel="Cerrar conceptos">
        <DialogHeader>
          <DialogTitle>Conceptos básicos</DialogTitle>
          <DialogDescription>Cómo leer la intensidad y el ritmo de tus ejercicios.</DialogDescription>
        </DialogHeader>
        <dl className="flex max-h-[60vh] flex-col gap-4 overflow-y-auto">
          {CONCEPTS.map((concept) => (
            <div key={concept.term} className="flex flex-col gap-1.5">
              <dt className="font-display text-lg font-bold">
                {concept.term} <span className="text-sm font-normal text-muted-foreground">· {concept.title}</span>
              </dt>
              <dd className="flex flex-col gap-1.5 text-sm">
                <p>{concept.text}</p>
                <ul className="list-disc pl-5">
                  {concept.examples.map((example) => (
                    <li key={example}>{example}</li>
                  ))}
                </ul>
              </dd>
            </div>
          ))}
        </dl>
      </DialogContent>
    </Dialog>
  );
}
