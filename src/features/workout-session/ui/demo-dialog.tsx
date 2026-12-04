"use client";

import { CirclePlayIcon } from "lucide-react";

import { Button } from "@/shared/ui/primitives/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/shared/ui/primitives/dialog";

import { Player } from "./player";
import type { PlayableVideo } from "./today-data";

// The exercise demo opens in a sheet; the embed only loads once she opens it.
export function DemoDialog({ exerciseName, video }: { exerciseName: string; video: PlayableVideo }) {
  return (
    <Dialog>
      <DialogTrigger render={<Button type="button" variant="soft" size="touch" />}>
        <CirclePlayIcon aria-hidden="true" data-icon="inline-start" />
        Ver demostración
      </DialogTrigger>
      <DialogContent closeLabel="Cerrar demostración">
        <DialogHeader>
          <DialogTitle>Demostración</DialogTitle>
          <DialogDescription>{exerciseName}</DialogDescription>
        </DialogHeader>
        <Player video={video} />
      </DialogContent>
    </Dialog>
  );
}
