import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { requireStaff } from "@/features/profiles/ui/require-staff";
import { toDisplayItems } from "@/features/assistant/ui/display";
import { AssistantWorkspace } from "@/features/assistant/ui/assistant-workspace";
import { ModelSettingsForm } from "@/features/assistant/ui/model-settings-form";
import { assistantStorage } from "@/features/assistant/ui/staff-session";
import { createServerSupabase } from "@/shared/infrastructure/supabase/server";

export const metadata: Metadata = { title: "Asistente" };

// The coach's assistant (odd/tasks/e11-assistant.md S1, S3). Staff only: requireStaff runs first.
async function Assistant({ searchParams }: { searchParams: Promise<{ c?: string | string[] }> }) {
  await connection();
  const { userId } = await staffUser();
  const storage = assistantStorage(await createServerSupabase());
  const [conversations, model, { c }] = await Promise.all([storage.conversations.list(userId), storage.settings.model(), searchParams]);
  const requested = typeof c === "string" ? c : null;
  const selected = requested && conversations.some((conversation) => conversation.id === requested) ? requested : null;
  const items = selected ? toDisplayItems(await storage.conversations.messages(selected)) : [];
  return (
    <>
      <h1 className="text-3xl">Asistente</h1>
      <p className="text-muted-foreground">Consulta y prepara contenido por chat. Todo queda como borrador; publicar y cambiar precios u ofertas pide tu confirmación.</p>
      <AssistantWorkspace key={selected ?? "new"} conversations={conversations} conversationId={selected} initialItems={items} />
      <ModelSettingsForm model={model} />
    </>
  );
}

async function staffUser(): Promise<{ userId: string }> {
  await requireStaff();
  const supabase = await createServerSupabase();
  const { data } = await supabase.auth.getClaims();
  return { userId: String(data?.claims.sub) };
}

export default function AssistantPage({ searchParams }: { searchParams: Promise<{ c?: string | string[] }> }) {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-10">
      <Suspense>
        <Assistant searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
