import type { ChatStreamEvent } from "../application/chat-turn";

// Splits a stream of NDJSON chunks into events; a line cut between chunks waits for its rest.
export function createNdjsonParser(onEvent: (event: ChatStreamEvent) => void) {
  let buffer = "";
  const emitLine = (line: string) => {
    if (!line.trim()) return;
    try {
      onEvent(JSON.parse(line) as ChatStreamEvent);
    } catch {
      // A malformed line is skipped: the rest of the stream is still useful.
    }
  };
  return {
    push(chunk: string) {
      buffer += chunk;
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      lines.forEach(emitLine);
    },
    end() {
      emitLine(buffer);
      buffer = "";
    },
  };
}
