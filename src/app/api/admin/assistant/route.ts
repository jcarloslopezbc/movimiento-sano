import { startChatTurn, type ChatStreamEvent } from "@/features/assistant/application/chat-turn";
import { assistantDeps, denied, readStaffSession } from "@/features/assistant/ui/staff-session";

const encoder = new TextEncoder();

// POST { conversationId?, text } -> NDJSON of ChatStreamEvent (one JSON per line). Staff only.
export async function POST(request: Request): Promise<Response> {
  const session = await readStaffSession();
  if (session.status !== "ok") return denied(session);

  const body: unknown = await request.json().catch(() => null);
  const { conversationId, text } = (body ?? {}) as { conversationId?: unknown; text?: unknown };
  if (typeof text !== "string" || (conversationId !== undefined && typeof conversationId !== "string")) {
    return Response.json({ error: "invalid" }, { status: 400 });
  }

  const started = await startChatTurn({ actorId: session.userId, conversationId, text }, assistantDeps(session.supabase));
  if (started.status === "invalid") return Response.json({ error: "invalid" }, { status: 400 });
  if (started.status === "not_found") return Response.json({ error: "not_found" }, { status: 404 });

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (event: ChatStreamEvent) => controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      try {
        await started.run(emit);
      } catch {
        emit({ type: "error", code: "unavailable", message: "El asistente no está disponible en este momento. Inténtalo de nuevo en unos minutos." });
      }
      controller.close();
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" } });
}
