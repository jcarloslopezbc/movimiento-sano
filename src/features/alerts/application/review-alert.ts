import { isStaff, type Role } from "@/features/profiles/domain/role";

import type { AlertRepository } from "./ports";

// "Marcar revisada" and "Resolver con nota" (odd/tasks/e7-check-ins.md S4, S5). The role is checked here
// as well as by the page guard and by the database (`acknowledge_alert` and `resolve_alert` refuse
// non staff), so a caller that forgot the guard still cannot change an alert.

export type ReviewResult =
  | { status: "ok" }
  | { status: "forbidden" }
  | { status: "not_found" }
  | { status: "already_resolved" }
  | { status: "note_required" }
  | { status: "note_too_long" };

const MAX_NOTE = 2000;

export async function acknowledgeAlert(repository: AlertRepository, actor: { role: Role | null }, id: string): Promise<ReviewResult> {
  if (!isStaff(actor.role)) return { status: "forbidden" };
  const alert = await repository.acknowledge(id);
  if (!alert) return { status: "not_found" };
  return alert.status === "resolved" ? { status: "already_resolved" } : { status: "ok" };
}

export async function resolveAlert(repository: AlertRepository, actor: { role: Role | null }, id: string, note: string): Promise<ReviewResult> {
  if (!isStaff(actor.role)) return { status: "forbidden" };
  const trimmed = note.trim();
  if (trimmed.length === 0) return { status: "note_required" };
  if (trimmed.length > MAX_NOTE) return { status: "note_too_long" };
  const alert = await repository.resolve(id, trimmed);
  if (!alert) return { status: "not_found" };
  // The database leaves a resolved alert (and its note) as it was.
  return alert.status === "resolved" && alert.note !== trimmed ? { status: "already_resolved" } : { status: "ok" };
}
