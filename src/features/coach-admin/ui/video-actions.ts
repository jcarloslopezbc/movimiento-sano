"use server";

import { revalidatePath } from "next/cache";

import { type AttachResult, attachVideo, detachVideo, searchVideos, type VideoTarget } from "@/features/program/application/edit-video";
import type { LibraryVideo } from "@/features/program/domain/video";

import type { FormState } from "./form-state";
import { EXERCISES_PATH, isUuid, PROGRAMS_PATH, staffContentRepository, staffVideoLibrary } from "./staff-content";

// Server Actions of the Bunny video picker (docs/technical-spec.md §7). Each one checks the staff
// role first and accepts only uuid ids; the Bunny API key stays on the server.

export type VideoSearchState =
  | { status: "ok"; videos: LibraryVideo[]; page: number; hasMore: boolean }
  | { status: "error"; message: string };

const NOT_CONFIGURED = "La librería de videos no está configurada en el servidor (falta BUNNY_STREAM_API_KEY).";
const BUNNY_DOWN = "No pudimos consultar Bunny. Intenta de nuevo en un momento.";
const GONE: FormState = { status: "error", message: "Ya no existe: alguien más lo borró. Recarga la página." };

export async function searchVideosAction(query: string, page: string): Promise<VideoSearchState> {
  const result = await searchVideos(await staffVideoLibrary(), query, page);
  if (result.status === "ok") return result;
  return { status: "error", message: result.status === "not_configured" ? NOT_CONFIGURED : BUNNY_DOWN };
}

const ATTACH_MESSAGES: Record<Exclude<AttachResult["status"], "attached">, string> = {
  not_configured: NOT_CONFIGURED,
  video_not_found: "Ese video ya no está en la librería de Bunny.",
  not_ready: "Bunny todavía está procesando ese video. Intenta más tarde.",
  forbidden: "Solo el equipo puede editar el contenido.",
  not_found: GONE.message!,
  unavailable: "No pudimos guardar el video. Intenta de nuevo en un momento.",
};

type Repository = Awaited<ReturnType<typeof staffContentRepository>>;

async function attach(repository: Repository, target: VideoTarget, guid: string, path: string): Promise<FormState> {
  const result = await attachVideo(repository, await staffVideoLibrary(), target, guid);
  if (result.status !== "attached") return { status: "error", message: ATTACH_MESSAGES[result.status] };
  revalidatePath(path, "layout");
  return { status: "saved", message: "Video guardado." };
}

async function detach(repository: Repository, target: VideoTarget, path: string): Promise<FormState> {
  const result = await detachVideo(repository, target);
  if (result.status !== "detached") return { status: "error", message: ATTACH_MESSAGES[result.status] };
  revalidatePath(path, "layout");
  return { status: "saved", message: "Video quitado." };
}

export async function attachDayVideoAction(templateId: string, dayId: string, guid: string): Promise<FormState> {
  const repository = await staffContentRepository();
  if (!isUuid(templateId) || !isUuid(dayId)) return GONE;
  return attach(repository, { kind: "day", templateId, dayId }, guid, PROGRAMS_PATH);
}

export async function detachDayVideoAction(templateId: string, dayId: string): Promise<FormState> {
  const repository = await staffContentRepository();
  if (!isUuid(templateId) || !isUuid(dayId)) return GONE;
  return detach(repository, { kind: "day", templateId, dayId }, PROGRAMS_PATH);
}

export async function attachExerciseVideoAction(exerciseId: string, guid: string): Promise<FormState> {
  const repository = await staffContentRepository();
  if (!isUuid(exerciseId)) return GONE;
  return attach(repository, { kind: "exercise", exerciseId }, guid, EXERCISES_PATH);
}

export async function detachExerciseVideoAction(exerciseId: string): Promise<FormState> {
  const repository = await staffContentRepository();
  if (!isUuid(exerciseId)) return GONE;
  return detach(repository, { kind: "exercise", exerciseId }, EXERCISES_PATH);
}
