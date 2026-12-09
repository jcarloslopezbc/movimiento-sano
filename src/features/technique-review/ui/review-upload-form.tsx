"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import * as tus from "tus-js-client";

import { Button } from "@/shared/ui/primitives/button";
import { Input } from "@/shared/ui/primitives/input";
import { Label } from "@/shared/ui/primitives/label";

import type { UploadPermission } from "../application/ports";
import { MAX_VIDEO_BYTES } from "../domain/submission";
import { prepareReviewUploadAction, submitReviewAction } from "./review-upload-actions";
import { uploadFingerprint } from "./upload-fingerprint";

// Bunny may need a moment to register the finished upload.
const SUBMIT_ATTEMPTS = 10;
const SUBMIT_RETRY_MS = 3000;

function upload(file: File, permission: UploadPermission, onProgress: (percent: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const task = new tus.Upload(file, {
      endpoint: permission.endpoint,
      retryDelays: [0, 3000, 5000, 10000, 20000],
      headers: {
        AuthorizationSignature: permission.signature,
        AuthorizationExpire: String(permission.expiresAt),
        VideoId: permission.videoId,
        LibraryId: permission.libraryId,
      },
      metadata: { filetype: file.type, title: permission.videoId },
      // Resume only this video's own upload, and forget it once finished.
      fingerprint: async (target) => uploadFingerprint(target, permission.videoId),
      removeFingerprintOnSuccess: true,
      onProgress: (sent, total) => onProgress(total > 0 ? Math.round((sent / total) * 100) : 0),
      onError: reject,
      onSuccess: () => resolve(),
    });
    task.findPreviousUploads().then((previous) => {
      const last = previous[0];
      if (last) task.resumeFromPreviousUpload(last);
      task.start();
    }, reject);
  });
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Sends the video of one paid review (odd/tasks/e15-technique-review.md S4): the file goes straight
// from her phone to the private library with a signed permission, then the server checks it arrived.
export function ReviewUploadForm({ reviewId }: { reviewId: string }) {
  const router = useRouter();
  const id = useId();
  const [exercise, setExercise] = useState("");
  const [note, setNote] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ exercise?: string; note?: string; file?: string }>({});
  const [pending, setPending] = useState(false);

  async function send(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);
    setFieldErrors({});
    if (!exercise.trim()) return setFieldErrors({ exercise: "Escribe qué ejercicio es (hasta 200 caracteres)." });
    if (!file) return setFieldErrors({ file: "Elige el video de tu ejercicio." });
    if (!file.type.startsWith("video/")) return setFieldErrors({ file: "El archivo debe ser un video." });
    if (file.size > MAX_VIDEO_BYTES) return setFieldErrors({ file: "El video pesa más de 500 MB. Graba uno más corto." });

    setPending(true);
    try {
      const prepared = await prepareReviewUploadAction(reviewId);
      if ("message" in prepared) return setMessage(prepared.message);
      setProgress(0);
      try {
        await upload(file, prepared.permission, setProgress);
      } catch {
        return setMessage("Se interrumpió la subida. Revisa tu conexión e intenta de nuevo: continuará donde se quedó.");
      }
      for (let attempt = 0; attempt < SUBMIT_ATTEMPTS; attempt += 1) {
        const result = await submitReviewAction(reviewId, exercise, note);
        if (result.status === "submitted") return router.refresh();
        if (result.status === "error") {
          setFieldErrors(result.fieldErrors ?? {});
          return setMessage(result.message);
        }
        await wait(SUBMIT_RETRY_MS);
      }
      setMessage("Tu video se subió pero aún se está registrando. Recarga la página en un minuto.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={send} className="flex flex-col gap-3" aria-label="Enviar video">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-exercise`}>¿Qué ejercicio es?</Label>
        <Input
          id={`${id}-exercise`}
          value={exercise}
          maxLength={200}
          onChange={(event) => setExercise(event.target.value)}
          aria-invalid={fieldErrors.exercise ? true : undefined}
          placeholder="Por ejemplo: sentadilla búlgara"
        />
        {fieldErrors.exercise ? <p className="text-sm text-destructive">{fieldErrors.exercise}</p> : null}
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-note`}>Nota para tu coach (opcional)</Label>
        <textarea
          id={`${id}-note`}
          value={note}
          maxLength={1000}
          rows={3}
          onChange={(event) => setNote(event.target.value)}
          className="rounded-lg border border-input bg-card px-3.5 py-2 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        />
        {fieldErrors.note ? <p className="text-sm text-destructive">{fieldErrors.note}</p> : null}
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-file`}>Video</Label>
        <input
          id={`${id}-file`}
          type="file"
          accept="video/*"
          onChange={(event) => setFile(event.target.files?.[0] ?? null)}
          aria-invalid={fieldErrors.file ? true : undefined}
          className="text-sm"
        />
        <p className="text-xs text-muted-foreground">Hasta 500 MB. Graba de lado o de frente, con todo tu cuerpo a la vista.</p>
        {fieldErrors.file ? <p className="text-sm text-destructive">{fieldErrors.file}</p> : null}
      </div>
      {progress !== null && pending ? (
        <p role="status" className="text-sm">
          Subiendo video: {progress}%
        </p>
      ) : null}
      {message ? (
        <p role="alert" className="text-sm font-semibold text-destructive">
          {message}
        </p>
      ) : null}
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? "Enviando…" : "Enviar video"}
      </Button>
    </form>
  );
}
