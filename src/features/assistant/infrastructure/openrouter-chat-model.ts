import "server-only";

import {
  ModelRateLimitedError,
  ModelUnavailableError,
  type AssistantMessage,
  type ChatMessage,
  type ChatModel,
  type ModelReply,
} from "../application/ports";

export type OpenRouterEnv = { apiKey: string | undefined; baseUrl: string; appUrl: string | undefined };

const DEFAULT_BASE_URL = "https://openrouter.ai/api/v1";

// OPENROUTER_BASE_URL lets the e2e suite point the adapter at a mock server.
export function readOpenRouterEnv(source: Record<string, string | undefined> = process.env): OpenRouterEnv {
  const baseUrl = (source.OPENROUTER_BASE_URL?.trim() || DEFAULT_BASE_URL).replace(/\/+$/, "");
  return { apiKey: source.OPENROUTER_API_KEY?.trim() || undefined, baseUrl, appUrl: source.APP_URL?.trim() || undefined };
}

type WireMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: { id: string; type: "function"; function: { name: string; arguments: string } }[] }
  | { role: "tool"; tool_call_id: string; content: string };

function toWire(message: ChatMessage): WireMessage {
  if (message.role === "tool") return { role: "tool", tool_call_id: message.toolCallId, content: message.content };
  if (message.role === "assistant") {
    const wire: WireMessage = { role: "assistant", content: message.content };
    if (message.toolCalls?.length) {
      wire.tool_calls = message.toolCalls.map((c) => ({ id: c.id, type: "function", function: { name: c.name, arguments: c.arguments } }));
    }
    return wire;
  }
  return { role: message.role, content: message.content };
}

const RATE_LIMIT_PATTERN = /rate.?limit|quota|too many requests|free-models-per-/i;

function isRateLimited(status: number, body: unknown): boolean {
  if (status === 429) return true;
  const error = (body as { error?: { code?: unknown; message?: unknown } } | null)?.error;
  if (!error) return false;
  return error.code === 429 || (typeof error.message === "string" && RATE_LIMIT_PATTERN.test(error.message));
}

function finishOf(reason: unknown): ModelReply["finish"] {
  return reason === "stop" || reason === "tool_calls" || reason === "length" ? reason : "other";
}

// OpenAI-compatible chat completions through OpenRouter's REST API (no SDK). Error messages
// are fixed strings: neither provider bodies nor the key are ever echoed.
export function createOpenRouterChatModel(env: OpenRouterEnv, fetcher: typeof fetch = fetch): ChatModel {
  return {
    async complete({ model, messages, tools, toolChoice = "auto" }) {
      if (!env.apiKey) throw new ModelUnavailableError("OPENROUTER_API_KEY is not configured");
      const headers: Record<string, string> = {
        Authorization: `Bearer ${env.apiKey}`,
        "Content-Type": "application/json",
        "X-Title": "Movimiento Sano",
      };
      if (env.appUrl) headers["HTTP-Referer"] = env.appUrl;

      let response: Response;
      try {
        response = await fetcher(`${env.baseUrl}/chat/completions`, {
          method: "POST",
          headers,
          body: JSON.stringify({
            model,
            messages: messages.map(toWire),
            tools: tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.parameters } })),
            tool_choice: toolChoice,
          }),
        });
      } catch {
        throw new ModelUnavailableError("OpenRouter could not be reached");
      }

      let body: unknown = null;
      try {
        body = await response.json();
      } catch {
        // handled below by status or malformed-reply checks
      }
      if (isRateLimited(response.status, body)) throw new ModelRateLimitedError("OpenRouter rate or quota limit reached");
      if (!response.ok) throw new ModelUnavailableError(`OpenRouter answered ${response.status}`);
      if ((body as { error?: unknown } | null)?.error) throw new ModelUnavailableError("OpenRouter returned an error");

      const choice = (body as { choices?: { message?: Record<string, unknown>; finish_reason?: unknown }[] } | null)?.choices?.[0];
      const raw = choice?.message;
      if (!raw || raw.role !== "assistant") throw new ModelUnavailableError("OpenRouter returned a malformed reply");

      const message: AssistantMessage = { role: "assistant", content: typeof raw.content === "string" ? raw.content : null };
      if (Array.isArray(raw.tool_calls) && raw.tool_calls.length) {
        message.toolCalls = raw.tool_calls.map((c: { id?: unknown; function?: { name?: unknown; arguments?: unknown } }) => {
          if (typeof c?.id !== "string" || typeof c.function?.name !== "string") throw new ModelUnavailableError("OpenRouter returned a malformed tool call");
          return { id: c.id, name: c.function.name, arguments: typeof c.function.arguments === "string" ? c.function.arguments : "{}" };
        });
      }
      return { message, finish: finishOf(choice.finish_reason) };
    },
  };
}
