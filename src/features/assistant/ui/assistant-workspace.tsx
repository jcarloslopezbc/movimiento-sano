"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";

import { Button } from "@/shared/ui/primitives/button";

import { MAX_CHAT_TEXT, type ChatStreamEvent } from "../application/chat-turn";
import type { ConversationSummary } from "../application/ports";
import { type DisplayItem, stepLabel } from "./display";
import { createNdjsonParser } from "./ndjson";
import { ProposalCard, type ProposalState } from "./proposal-card";

type ThreadItem =
  | DisplayItem
  | { kind: "proposal"; actionId: string; summary: string; state: ProposalState }
  | { kind: "error"; message: string };

const UNAVAILABLE = "El asistente no está disponible en este momento. Inténtalo de nuevo en unos minutos.";

const OUTCOME_TEXT: Record<string, string> = {
  confirmed: "Listo: el cambio se aplicó.",
  rejected: "Descartaste el cambio; no se aplicó.",
  not_pending: "Esta propuesta ya se resolvió.",
  not_found: "No encontramos esta propuesta.",
  not_confirmable: "Esta propuesta ya no se puede ejecutar.",
};

export function AssistantWorkspace({
  conversations: initialConversations,
  conversationId: initialConversationId,
  initialItems,
}: {
  conversations: ConversationSummary[];
  conversationId: string | null;
  initialItems: DisplayItem[];
}) {
  const router = useRouter();
  const [conversations, setConversations] = useState(initialConversations);
  const [conversationId, setConversationId] = useState(initialConversationId);
  const [items, setItems] = useState<ThreadItem[]>(initialItems);
  const [text, setText] = useState("");
  const [thinking, setThinking] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: "end" });
  }, [items, thinking]);

  function startNew() {
    if (thinking) return;
    setConversationId(null);
    setItems([]);
    setText("");
    if (initialConversationId) router.push("/admin/asistente");
  }

  function apply(event: ChatStreamEvent, userText: string) {
    if (event.type === "conversation") {
      setConversationId(event.id);
      setConversations((current) =>
        current.some((c) => c.id === event.id) ? current : [{ id: event.id, title: userText.slice(0, 60), updatedAt: new Date().toISOString() }, ...current],
      );
    } else if (event.type === "tool") {
      setItems((current) => [...current, { kind: "step", label: stepLabel(event.name), failed: event.status === "error" }]);
    } else if (event.type === "proposal") {
      setItems((current) => [...current, { kind: "proposal", actionId: event.actionId, summary: event.summary, state: { phase: "idle" } }]);
    } else if (event.type === "reply") {
      setItems((current) => [...current, { kind: "assistant", text: event.text }]);
    } else {
      setItems((current) => [...current, { kind: "error", message: event.message }]);
    }
  }

  async function send(event: FormEvent) {
    event.preventDefault();
    const userText = text.trim();
    if (!userText || thinking) return;
    setText("");
    setItems((current) => [...current, { kind: "user", text: userText }]);
    setThinking(true);
    try {
      const response = await fetch("/api/admin/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId: conversationId ?? undefined, text: userText }),
      });
      if (!response.ok || !response.body) throw new Error("request failed");
      const parser = createNdjsonParser((streamed) => apply(streamed, userText));
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        parser.push(decoder.decode(value, { stream: true }));
      }
      parser.end();
    } catch {
      setItems((current) => [...current, { kind: "error", message: UNAVAILABLE }]);
    } finally {
      setThinking(false);
    }
  }

  function setProposalState(actionId: string, state: ProposalState) {
    setItems((current) => current.map((item) => (item.kind === "proposal" && item.actionId === actionId ? { ...item, state } : item)));
  }

  async function decide(actionId: string, decision: "confirm" | "reject") {
    setProposalState(actionId, { phase: "busy" });
    try {
      const response = await fetch(`/api/admin/assistant/actions/${actionId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision }),
      });
      const outcome = (await response.json()) as { status?: string; message?: string };
      const result = outcome.status === "failed" ? `No se pudo aplicar: ${outcome.message ?? "inténtalo de nuevo."}` : (OUTCOME_TEXT[outcome.status ?? ""] ?? UNAVAILABLE);
      setProposalState(actionId, { phase: "done", result });
    } catch {
      setProposalState(actionId, { phase: "done", result: UNAVAILABLE });
    }
  }

  return (
    <div className="flex flex-col gap-6 md:flex-row">
      <nav aria-label="Conversaciones" className="flex shrink-0 flex-col gap-2 md:w-64">
        <Button type="button" variant="outline" onClick={startNew} disabled={thinking}>
          Nueva conversación
        </Button>
        <ul className="flex max-h-72 flex-col gap-1 overflow-y-auto md:max-h-[60vh]">
          {conversations.map((conversation) => (
            <li key={conversation.id}>
              <Link
                href={`/admin/asistente?c=${conversation.id}`}
                aria-current={conversation.id === conversationId ? "page" : undefined}
                className={`flex min-h-11 items-center rounded-lg px-3 py-2 text-sm ${conversation.id === conversationId ? "border border-border bg-card font-bold" : "text-muted-foreground hover:bg-muted"}`}
              >
                <span className="line-clamp-2">{conversation.title}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <section aria-label="Chat con el asistente" className="flex min-w-0 flex-1 flex-col gap-4">
        <div role="log" aria-live="polite" className="flex min-h-64 flex-col gap-3 rounded-lg border border-border bg-muted/40 p-4">
          {items.length === 0 && !thinking ? (
            <p className="text-muted-foreground">Pídeme consultar o preparar contenido: programas, bloques, rutinas, ejercicios, biblioteca u ofertas.</p>
          ) : null}
          {items.map((item, index) => {
            if (item.kind === "user") {
              return (
                <p key={index} className="max-w-[85%] self-end rounded-2xl bg-primary px-4 py-2 text-primary-foreground">
                  {item.text}
                </p>
              );
            }
            if (item.kind === "assistant") {
              return (
                <p key={index} className="max-w-[85%] self-start whitespace-pre-wrap rounded-2xl border border-border bg-card px-4 py-2">
                  {item.text}
                </p>
              );
            }
            if (item.kind === "step") {
              return (
                <p key={index} className="text-xs text-muted-foreground">
                  {item.label}
                  {item.failed ? " (con error)" : ""}
                </p>
              );
            }
            if (item.kind === "proposal") {
              return <ProposalCard key={index} summary={item.summary} state={item.state} onDecide={(decision) => decide(item.actionId, decision)} />;
            }
            return (
              <p key={index} role="alert" className="rounded-lg border-2 border-destructive/40 bg-destructive/10 px-4 py-3 text-sm font-semibold text-destructive">
                {item.message}
              </p>
            );
          })}
          {thinking ? (
            <p role="status" className="text-sm text-muted-foreground">
              Pensando…
            </p>
          ) : null}
          <div ref={endRef} />
        </div>

        <form onSubmit={send} className="flex flex-col gap-2 sm:flex-row" aria-label="Enviar mensaje">
          <label htmlFor="assistant-text" className="sr-only">
            Mensaje para el asistente
          </label>
          <textarea
            id="assistant-text"
            value={text}
            onChange={(event) => setText(event.target.value)}
            maxLength={MAX_CHAT_TEXT}
            rows={2}
            placeholder="Escribe tu mensaje"
            className="min-h-11 flex-1 resize-y rounded-lg border border-input bg-card px-3.5 py-2 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          />
          <Button type="submit" disabled={thinking || !text.trim()} className="sm:self-end">
            Enviar
          </Button>
        </form>
      </section>
    </div>
  );
}
