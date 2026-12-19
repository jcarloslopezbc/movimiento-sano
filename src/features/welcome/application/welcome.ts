import { type EquipmentErrors, hasWelcome, parseEquipment, parseWelcomeText, welcomeStatus, type WelcomeStatus } from "../domain/welcome";
import type { ProgramWelcome, WelcomeRepository } from "./ports";

// odd/tasks/e14-wix-parity.md S2.

export type StudentWelcome = ProgramWelcome & { programTitle: string; status: WelcomeStatus };

// The welcome of the program she is enrolled in today, and whether she opened it since its last
// change (odd/tasks/e23-welcome-unread.md); null without one or when it is empty.
export async function readWelcome(repository: Pick<WelcomeRepository, "activeEnrollment" | "welcome" | "seenAt">, request: { userId: string; today: string }): Promise<StudentWelcome | null> {
  const enrollment = await repository.activeEnrollment(request.userId, request.today);
  if (!enrollment) return null;
  const [welcome, seenAt] = await Promise.all([repository.welcome(enrollment.programId), repository.seenAt(request.userId, enrollment.programId)]);
  if (!welcome || !hasWelcome(welcome)) return null;
  return { programTitle: enrollment.programTitle, ...welcome, status: welcomeStatus({ updatedAt: welcome.updatedAt, seenAt }) };
}

// She opened the welcome: recorded for the program she is enrolled in today, never one the client names.
export async function markWelcomeSeen(repository: Pick<WelcomeRepository, "activeEnrollment" | "markSeen">, request: { userId: string; today: string }): Promise<void> {
  const enrollment = await repository.activeEnrollment(request.userId, request.today);
  if (!enrollment) return;
  await repository.markSeen(request.userId, enrollment.programId);
}

export type EditResult = { status: "saved" } | { status: "invalid"; errors: EquipmentErrors | { welcomeMd: true } } | { status: "unavailable" };

async function write(action: () => Promise<void>): Promise<EditResult> {
  try {
    await action();
    return { status: "saved" };
  } catch {
    return { status: "unavailable" };
  }
}

export async function saveWelcomeText(repository: Pick<WelcomeRepository, "setWelcomeText">, input: { programId: string; text: unknown }): Promise<EditResult> {
  const text = parseWelcomeText(input.text);
  if (text === undefined) return { status: "invalid", errors: { welcomeMd: true } };
  return write(() => repository.setWelcomeText(input.programId, text));
}

export async function addEquipment(repository: Pick<WelcomeRepository, "addEquipment">, input: { programId: string; name: unknown; url: unknown }): Promise<EditResult> {
  const parsed = parseEquipment(input);
  if (parsed.status === "invalid") return parsed;
  return write(() => repository.addEquipment(input.programId, parsed.value));
}

export async function updateEquipment(repository: Pick<WelcomeRepository, "updateEquipment">, input: { id: string; name: unknown; url: unknown }): Promise<EditResult> {
  const parsed = parseEquipment(input);
  if (parsed.status === "invalid") return parsed;
  return write(() => repository.updateEquipment(input.id, parsed.value));
}

export async function deleteEquipment(repository: Pick<WelcomeRepository, "deleteEquipment">, input: { id: string }): Promise<EditResult> {
  return write(() => repository.deleteEquipment(input.id));
}
