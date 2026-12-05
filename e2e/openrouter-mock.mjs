// Stand-in for OpenRouter's chat completions in e2e tests (the assistant calls it server-side). Replies
// are scripted by the last message of the conversation:
//   last message is the coach's text ("user"):
//     contains "límite"          -> HTTP 429 (the quota is exhausted)
//     contains "lista programas" -> tool call list_programs
//     contains "publica"         -> tool call publish_program with the first uuid found in the text
//     "renombra el programa <id> a <title>" -> tool call edit_program with that id and title
//     anything else              -> a plain text reply
//   last message is a tool result -> the final text for the tool that ran
import { createServer } from "node:http";

const PORT = Number(process.env.OPENROUTER_MOCK_PORT ?? 3102);
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

function send(response, status, body) {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
}

const reply = (message, finish = "stop") => ({ id: "mock", choices: [{ index: 0, message: { role: "assistant", ...message }, finish_reason: finish }] });
const toolCall = (name, args) =>
  reply({ content: null, tool_calls: [{ id: `call_${name}`, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, "tool_calls");

function script(messages) {
  const last = messages.at(-1);
  if (last?.role === "tool") {
    const name = String(last.tool_call_id ?? "").replace(/^call_/, "");
    if (name === "publish_program") return reply({ content: "Preparé la publicación. Pulsa Confirmar para aplicarla." });
    if (name === "edit_program") return reply({ content: "Preparé el cambio. Pulsa Confirmar para aplicarlo." });
    return reply({ content: "Estos son tus programas." });
  }
  const text = String(last?.content ?? "");
  if (/límite/i.test(text)) return null;
  if (/lista programas/i.test(text)) return toolCall("list_programs", {});
  const rename = text.match(/renombra el programa (\S+) a (.+)$/i);
  if (rename) return UUID.test(rename[1]) ? toolCall("edit_program", { programId: rename[1], title: rename[2].trim() }) : reply({ content: "Necesito el id del programa." });
  if (/publica/i.test(text)) {
    const programId = text.match(UUID)?.[0];
    return programId ? toolCall("publish_program", { programId }) : reply({ content: "Necesito el id del programa." });
  }
  return reply({ content: "Hola, coach." });
}

createServer((request, response) => {
  const url = new URL(request.url ?? "/", `http://127.0.0.1:${PORT}`);
  if (url.pathname === "/health") return send(response, 200, { ok: true });
  if (request.method !== "POST" || url.pathname !== "/chat/completions") return send(response, 404, { error: { message: "Not found" } });
  let raw = "";
  request.on("data", (chunk) => (raw += chunk));
  request.on("end", () => {
    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      return send(response, 400, { error: { message: "Bad JSON" } });
    }
    const result = script(Array.isArray(body.messages) ? body.messages : []);
    if (result === null) return send(response, 429, { error: { code: 429, message: "Rate limit exceeded: free-models-per-day" } });
    send(response, 200, result);
  });
}).listen(PORT, "127.0.0.1");
