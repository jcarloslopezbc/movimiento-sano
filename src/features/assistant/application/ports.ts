// Contract of the coach's assistant (odd/tasks/e11-assistant.md). Provider-neutral: the model
// adapter maps these shapes to OpenRouter's OpenAI-compatible chat completions.

export type JsonSchema = Record<string, unknown>;

export type ToolCall = { id: string; name: string; arguments: string /* raw JSON from the model */ };

export type ChatMessage =
  | { role: "system"; content: string }
  | { role: "user"; content: string }
  | { role: "assistant"; content: string | null; toolCalls?: ToolCall[] }
  | { role: "tool"; toolCallId: string; content: string };

export type AssistantMessage = Extract<ChatMessage, { role: "assistant" }>;

export type ToolDefinition = { name: string; description: string; parameters: JsonSchema };

export type ModelReply = { message: AssistantMessage; finish: "stop" | "tool_calls" | "length" | "other" };

// S4: the provider said the quota or rate limit is exhausted.
export class ModelRateLimitedError extends Error {}
// Any other provider failure (network, 5xx, malformed reply, missing key).
export class ModelUnavailableError extends Error {}

export type ChatModel = {
  // toolChoice "none" asks for a plain text reply (default "auto").
  complete(input: { model: string; messages: ChatMessage[]; tools: ToolDefinition[]; toolChoice?: "auto" | "none" }): Promise<ModelReply>;
};

// Who is acting: the signed-in staff member (requireStaff already passed).
export type ToolContext = { actorId: string; conversationId: string };

// A tool that proposes never acts on its own: the coach confirms first (S6, S6b).
export type Proposal = { summary: string; input: unknown };

export type ToolOutcome =
  | { status: "ok"; data: unknown }
  | { status: "error"; message: string }
  | { status: "needs_confirmation"; proposal: Proposal };

export type AssistantTool = ToolDefinition & {
  // read: queries; draft: content through the admin use cases; confirm: S6.
  kind: "read" | "draft" | "confirm";
  // read and draft act here; confirm returns needs_confirmation with the validated input. A draft
  // tool also returns needs_confirmation when it would touch an already published program (S6b).
  run(input: unknown, context: ToolContext): Promise<ToolOutcome>;
  // Required for any tool that can return needs_confirmation: runs the proposal once the coach
  // pressed "Confirmar".
  execute?(input: unknown, context: ToolContext): Promise<ToolOutcome>;
};

export type ActionStatus = "done" | "failed" | "pending" | "confirmed" | "rejected";

// One row of agent_actions (S7).
export type ActionRecord = {
  id: string;
  conversationId: string;
  actorId: string;
  tool: string;
  input: unknown;
  status: ActionStatus;
  result: unknown;
  summary: string | null;
  confirmedBy: string | null;
  createdAt: string;
};

export type ActionLog = {
  record(entry: { conversationId: string; actorId: string; tool: string; input: unknown; status: ActionStatus; result: unknown; summary?: string | null }): Promise<ActionRecord>;
  get(id: string): Promise<ActionRecord | null>;
  // pending → confirmed/rejected, once; returns null when it was not pending anymore.
  settle(id: string, update: { status: "confirmed" | "rejected" | "failed"; result: unknown; confirmedBy: string }): Promise<ActionRecord | null>;
};

export type ConversationSummary = { id: string; title: string; updatedAt: string };

export type ConversationStore = {
  create(input: { ownerId: string; title: string }): Promise<ConversationSummary>;
  list(ownerId: string): Promise<ConversationSummary[]>;
  messages(conversationId: string): Promise<ChatMessage[]>;
  append(conversationId: string, messages: ChatMessage[]): Promise<void>;
};

export const DEFAULT_ASSISTANT_MODEL = "nvidia/nemotron-3-ultra-550b-a55b:free";

export type AssistantSettings = {
  model(): Promise<string>;
  setModel(model: string): Promise<void>;
};

// What the route streams to the chat as NDJSON (S1).
export type AssistantEvent =
  | { type: "tool"; name: string; status: "ok" | "error" }
  | { type: "proposal"; actionId: string; summary: string }
  | { type: "reply"; text: string }
  | { type: "error"; code: "rate_limited" | "unavailable" | "too_many_steps"; message: string };
