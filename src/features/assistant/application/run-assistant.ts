import type {
  ActionLog,
  AssistantEvent,
  AssistantTool,
  ChatMessage,
  ChatModel,
  ToolCall,
  ToolContext,
  ToolOutcome,
} from "./ports";
import { ModelRateLimitedError, ModelUnavailableError } from "./ports";

export const MAX_MODEL_CALLS = 8;
const MAX_RESULT_CHARS = 20_000;

export const RATE_LIMITED_MESSAGE = "Se agotó el uso del modelo por ahora. Inténtalo más tarde.";
const UNAVAILABLE_MESSAGE = "El asistente no está disponible en este momento. Inténtalo de nuevo en unos minutos.";
// Sent (never stored) on the last allowed call, so a long request ends with a progress summary.
const STEP_LIMIT_INSTRUCTION =
  "Llegaste al límite de pasos para este mensaje: no uses herramientas. Resume en pocas líneas qué hiciste y qué falta, y dile a la coach que escriba \"continúa\" para seguir.";
const TOO_MANY_STEPS_MESSAGE = "No pude terminar la solicitud en un número razonable de pasos. Intenta pedirlo en partes más pequeñas.";

export const SYSTEM_PROMPT = [
  "Eres el asistente de administración de una coach de fitness (Movimiento Sano). Respondes siempre en español de México, de forma breve y clara.",
  "Usa las herramientas para consultar o preparar datos; nunca inventes ids ni datos: consúltalos primero.",
  "Todo lo que crees o edites queda como borrador sin publicar.",
  "Si el programa ya está publicado, crear, editar o quitar cualquier cosa de él (el programa, sus bloques, rutinas, días y ejercicios del día) también se propone y espera a que la coach pulse \"Confirmar\"; en un programa sin publicar se aplica directo.",
  "Publicar o despublicar un programa y cambiar precios u ofertas requieren confirmación: propón el cambio con la herramienta y espera a que la coach pulse \"Confirmar\"; nunca digas que ya se hizo antes de eso.",
  "Confirmar transferencias y dar acceso manual están fuera de tu alcance: indícale que lo haga en la pantalla de Pagos (/admin/pagos).",
  "Nunca pidas ni reveles las respuestas del cuestionario de salud de las alumnas.",
].join("\n");

export type RunAssistantInput = {
  conversationId: string;
  actorId: string;
  userText: string;
  model: string;
  history: ChatMessage[];
  tools: AssistantTool[];
  chat: ChatModel;
  actions: ActionLog;
  onEvent: (event: AssistantEvent) => void;
};

function serialize(value: unknown): string {
  const json = JSON.stringify(value) ?? "null";
  if (json.length <= MAX_RESULT_CHARS) return json;
  return JSON.stringify({ truncated: true, note: "Resultado demasiado grande; pide un subconjunto más específico.", partial: json.slice(0, MAX_RESULT_CHARS - 200) });
}

// The agent loop: the model may call tools on MAX_MODEL_CALLS - 1 calls; the last call must reply
// in text with a progress summary. Returns the messages to
// persist (user, assistant turns, tool results); the system prompt is never stored.
export async function runAssistant(input: RunAssistantInput): Promise<ChatMessage[]> {
  const { tools, onEvent } = input;
  const context: ToolContext = { actorId: input.actorId, conversationId: input.conversationId };
  const added: ChatMessage[] = [{ role: "user", content: input.userText }];
  const definitions = tools.map(({ name, description, parameters }) => ({ name, description, parameters }));

  for (let step = 0; step < MAX_MODEL_CALLS; step++) {
    const last = step === MAX_MODEL_CALLS - 1;
    let reply;
    try {
      reply = await input.chat.complete({
        model: input.model,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          ...input.history,
          ...added,
          ...(last ? [{ role: "system" as const, content: STEP_LIMIT_INSTRUCTION }] : []),
        ],
        tools: definitions,
        toolChoice: last ? "none" : "auto",
      });
    } catch (error) {
      if (error instanceof ModelRateLimitedError) onEvent({ type: "error", code: "rate_limited", message: RATE_LIMITED_MESSAGE });
      else if (error instanceof ModelUnavailableError) onEvent({ type: "error", code: "unavailable", message: UNAVAILABLE_MESSAGE });
      else throw error;
      return added;
    }

    const calls = reply.message.toolCalls ?? [];
    // A model that ignores toolChoice "none" gets nothing run or stored: unanswered tool calls
    // would break the next turn's history.
    if (last && calls.length > 0) break;
    added.push(reply.message);
    if (calls.length === 0) {
      onEvent({ type: "reply", text: reply.message.content ?? "" });
      return added;
    }
    for (const toolCall of calls) {
      added.push({ role: "tool", toolCallId: toolCall.id, content: await dispatch(toolCall) });
    }
  }

  onEvent({ type: "error", code: "too_many_steps", message: TOO_MANY_STEPS_MESSAGE });
  return added;

  async function dispatch(toolCall: ToolCall): Promise<string> {
    const log = (status: "done" | "failed" | "pending", result: unknown, args: unknown, summary?: string) =>
      input.actions.record({ conversationId: input.conversationId, actorId: input.actorId, tool: toolCall.name, input: args, status, result, summary });
    const fail = async (message: string, args: unknown) => {
      await log("failed", { error: message }, args);
      onEvent({ type: "tool", name: toolCall.name, status: "error" });
      return serialize({ error: message });
    };

    const tool = tools.find((t) => t.name === toolCall.name);
    if (!tool) return fail(`La herramienta "${toolCall.name}" no existe.`, toolCall.arguments);
    let args: unknown;
    try {
      args = toolCall.arguments.trim() ? JSON.parse(toolCall.arguments) : {};
    } catch {
      return fail("Los argumentos no son JSON válido.", toolCall.arguments);
    }

    let outcome: ToolOutcome;
    try {
      outcome = await tool.run(args, context);
    } catch {
      return fail("La herramienta falló de forma inesperada.", args);
    }

    if (outcome.status === "needs_confirmation" && tool.execute) {
      const record = await log("pending", null, outcome.proposal.input, outcome.proposal.summary);
      onEvent({ type: "proposal", actionId: record.id, summary: outcome.proposal.summary });
      return serialize({ status: "awaiting_confirmation", summary: outcome.proposal.summary, note: "La coach debe pulsar \"Confirmar\"; aún no se ejecutó nada." });
    }
    if (outcome.status === "ok") {
      await log("done", outcome.data, args);
      onEvent({ type: "tool", name: tool.name, status: "ok" });
      return serialize(outcome.data);
    }
    return fail(outcome.status === "error" ? outcome.message : "La herramienta no puede proponer cambios.", args);
  }
}
