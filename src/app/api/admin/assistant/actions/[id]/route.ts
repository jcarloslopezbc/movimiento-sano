import { confirmRequest } from "@/features/assistant/application/confirm-request";
import { assistantDeps, denied, readStaffSession } from "@/features/assistant/ui/staff-session";

// POST { decision: "confirm" | "reject" } on a pending proposal of the coach's own conversation.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const session = await readStaffSession();
  if (session.status !== "ok") return denied(session);

  const body: unknown = await request.json().catch(() => null);
  const decision = (body as { decision?: unknown } | null)?.decision;
  if (decision !== "confirm" && decision !== "reject") return Response.json({ error: "invalid" }, { status: 400 });

  const { id } = await params;
  const deps = assistantDeps(session.supabase);
  try {
    const outcome = await confirmRequest({ actionId: id, actorId: session.userId, decision }, deps);
    return Response.json(outcome, { status: outcome.status === "not_found" ? 404 : 200 });
  } catch {
    return Response.json({ status: "failed", message: "No pudimos completar la acción. Inténtalo de nuevo." }, { status: 500 });
  }
}
