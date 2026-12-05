import type { ActionLog, AssistantTool } from "./ports";

export type ConfirmOutcome =
  | { status: "confirmed"; result: unknown }
  | { status: "failed"; message: string }
  | { status: "rejected" }
  | { status: "not_found" }
  | { status: "not_pending" }
  | { status: "not_confirmable" };

// The coach's decision on a pending proposal (S6, S6b). Any tool that implements `execute` can be confirmed. Confirming first claims the action (the
// database settles pending → confirmed only once), then runs the tool, so a double click or a second
// tab never applies the change twice. The outcome is audited as its own agent_actions row.
export async function confirmAction(input: {
  actionId: string;
  actorId: string;
  decision: "confirm" | "reject";
  tools: AssistantTool[];
  actions: ActionLog;
}): Promise<ConfirmOutcome> {
  const { actions, actorId } = input;
  const record = await actions.get(input.actionId);
  if (!record) return { status: "not_found" };
  if (record.status !== "pending") return { status: "not_pending" };
  const tool = input.tools.find((t) => t.name === record.tool);
  if (!tool?.execute) return { status: "not_confirmable" };

  if (input.decision === "reject") {
    const settled = await actions.settle(record.id, { status: "rejected", result: null, confirmedBy: actorId });
    return settled ? { status: "rejected" } : { status: "not_pending" };
  }

  const claimed = await actions.settle(record.id, { status: "confirmed", result: null, confirmedBy: actorId });
  if (!claimed) return { status: "not_pending" };

  let message: string | null = null;
  let data: unknown = null;
  try {
    const outcome = await tool.execute(record.input, { actorId, conversationId: record.conversationId });
    if (outcome.status === "ok") data = outcome.data;
    else message = outcome.status === "error" ? outcome.message : "La acción no se pudo ejecutar.";
  } catch {
    message = "La acción falló de forma inesperada.";
  }

  await actions.record({
    conversationId: record.conversationId,
    actorId,
    tool: record.tool,
    input: record.input,
    status: message === null ? "done" : "failed",
    result: message === null ? { confirmedAction: record.id, data } : { confirmedAction: record.id, error: message },
    summary: record.summary,
  });
  return message === null ? { status: "confirmed", result: data } : { status: "failed", message };
}
