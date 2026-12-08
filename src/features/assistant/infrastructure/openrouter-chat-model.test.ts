import { describe, expect, it, vi } from "vitest";

import { ModelRateLimitedError, ModelUnavailableError, type ChatMessage } from "../application/ports";

vi.mock("server-only", () => ({}));
const { createOpenRouterChatModel, readOpenRouterEnv } = await import("./openrouter-chat-model");

const env = { apiKey: "sk-or-secret", baseUrl: "https://openrouter.test/api/v1", appUrl: "https://app.test" };
const tools = [{ name: "list_programs", description: "Lists programs", parameters: { type: "object", properties: {} } }];
const messages: ChatMessage[] = [
  { role: "system", content: "sys" },
  { role: "user", content: "hola" },
  { role: "assistant", content: null, toolCalls: [{ id: "c1", name: "list_programs", arguments: "{}" }] },
  { role: "tool", toolCallId: "c1", content: '{"ok":true}' },
];

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const okBody = (message: unknown, finish = "stop") => ({ choices: [{ message, finish_reason: finish }] });

describe("createOpenRouterChatModel", () => {
  it("forbids tool calls when asked for tool choice none", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => json(okBody({ role: "assistant", content: "resumen" })));
    await createOpenRouterChatModel(env, fetcher).complete({ model: "m", messages, tools, toolChoice: "none" });
    const body = JSON.parse(fetcher.mock.calls[0]![1]?.body as string);
    expect(body.tool_choice).toBe("none");
    expect(body.tools).toHaveLength(1);
  });

  it("posts the OpenAI-shaped request with auth headers, tools and mapped messages", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => json(okBody({ role: "assistant", content: "listo" })));
    const model = createOpenRouterChatModel(env, fetcher);

    await model.complete({ model: "m/x", messages, tools });

    const [url, init] = fetcher.mock.calls[0]!;
    expect(url).toBe("https://openrouter.test/api/v1/chat/completions");
    expect(init?.method).toBe("POST");
    const headers = init?.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer sk-or-secret");
    expect(headers["HTTP-Referer"]).toBe("https://app.test");
    expect(headers["X-Title"]).toBe("Movimiento Sano");
    const body = JSON.parse(init?.body as string);
    expect(body.model).toBe("m/x");
    expect(body.tool_choice).toBe("auto");
    expect(body.tools).toEqual([
      { type: "function", function: { name: "list_programs", description: "Lists programs", parameters: tools[0]!.parameters } },
    ]);
    expect(body.messages[2]).toEqual({
      role: "assistant",
      content: null,
      tool_calls: [{ id: "c1", type: "function", function: { name: "list_programs", arguments: "{}" } }],
    });
    expect(body.messages[3]).toEqual({ role: "tool", tool_call_id: "c1", content: '{"ok":true}' });
  });

  it("omits the referer when APP_URL is not set", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => json(okBody({ role: "assistant", content: "x" })));
    await createOpenRouterChatModel({ ...env, appUrl: undefined }, fetcher).complete({ model: "m", messages, tools });
    expect((fetcher.mock.calls[0]![1]?.headers as Record<string, string>)["HTTP-Referer"]).toBeUndefined();
  });

  it("maps a tool_calls reply back to the neutral shape", async () => {
    const fetcher = async () =>
      json(
        okBody(
          { role: "assistant", content: null, tool_calls: [{ id: "c9", type: "function", function: { name: "list_programs", arguments: '{"a":1}' } }] },
          "tool_calls",
        ),
      );
    const reply = await createOpenRouterChatModel(env, fetcher).complete({ model: "m", messages, tools });
    expect(reply.finish).toBe("tool_calls");
    expect(reply.message).toEqual({ role: "assistant", content: null, toolCalls: [{ id: "c9", name: "list_programs", arguments: '{"a":1}' }] });
  });

  it("maps a plain text reply", async () => {
    const reply = await createOpenRouterChatModel(env, async () => json(okBody({ role: "assistant", content: "hola" }))).complete({ model: "m", messages, tools });
    expect(reply).toEqual({ message: { role: "assistant", content: "hola" }, finish: "stop" });
  });

  it("maps 429 to ModelRateLimitedError", async () => {
    const model = createOpenRouterChatModel(env, async () => json({ error: { message: "slow down" } }, 429));
    await expect(model.complete({ model: "m", messages, tools })).rejects.toBeInstanceOf(ModelRateLimitedError);
  });

  it("maps a rate or quota error body (even with 200) to ModelRateLimitedError", async () => {
    const model = createOpenRouterChatModel(env, async () => json({ error: { code: 429, message: "Rate limit exceeded: free-models-per-day" } }));
    await expect(model.complete({ model: "m", messages, tools })).rejects.toBeInstanceOf(ModelRateLimitedError);
  });

  it.each([
    ["500", async () => json({ error: { message: "boom" } }, 500)],
    ["error body", async () => json({ error: { message: "bad model" } })],
    ["no choices", async () => json({ choices: [] })],
    ["not json", async () => new Response("<html>", { status: 200 })],
    ["network", async () => { throw new Error("socket closed"); }],
  ])("maps %s to ModelUnavailableError", async (_name, fetcher) => {
    const model = createOpenRouterChatModel(env, fetcher as typeof fetch);
    await expect(model.complete({ model: "m", messages, tools })).rejects.toBeInstanceOf(ModelUnavailableError);
  });

  it("throws ModelUnavailableError without a key and never calls the network", async () => {
    const fetcher = vi.fn();
    const model = createOpenRouterChatModel({ ...env, apiKey: undefined }, fetcher as unknown as typeof fetch);
    await expect(model.complete({ model: "m", messages, tools })).rejects.toBeInstanceOf(ModelUnavailableError);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("never leaks the key in error messages", async () => {
    const fetcher = async () => json({ error: { message: "invalid key sk-or-secret" } }, 401);
    const error = await createOpenRouterChatModel(env, fetcher).complete({ model: "m", messages, tools }).catch((e: Error) => e);
    expect((error as Error).message).not.toContain("sk-or-secret");
    const netError = await createOpenRouterChatModel(env, async () => { throw new Error("failed with sk-or-secret"); }).complete({ model: "m", messages, tools }).catch((e: Error) => e);
    expect((netError as Error).message).not.toContain("sk-or-secret");
  });
});

describe("readOpenRouterEnv", () => {
  it("reads key, base URL (default and override) and app URL", () => {
    expect(readOpenRouterEnv({ OPENROUTER_API_KEY: " k ", APP_URL: "https://a" })).toEqual({ apiKey: "k", baseUrl: "https://openrouter.ai/api/v1", appUrl: "https://a" });
    expect(readOpenRouterEnv({ OPENROUTER_BASE_URL: "http://127.0.0.1:9/v1/" })).toEqual({ apiKey: undefined, baseUrl: "http://127.0.0.1:9/v1", appUrl: undefined });
  });
});
