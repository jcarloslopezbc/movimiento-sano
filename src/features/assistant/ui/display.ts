import type { ChatMessage } from "../application/ports";

export type DisplayItem =
  | { kind: "user"; text: string }
  | { kind: "assistant"; text: string }
  | { kind: "step"; label: string; failed?: boolean };

const STEP_LABELS: Record<string, string> = {
  list_programs: "Consultó programas",
  get_program: "Consultó un programa",
  list_routines: "Consultó rutinas",
  list_day_exercises: "Consultó los ejercicios de un día",
  list_exercises: "Consultó ejercicios",
  list_library_categories: "Consultó las categorías de la biblioteca",
  list_library_items: "Consultó la biblioteca",
  list_offers: "Consultó ofertas",
  list_open_alerts: "Consultó alertas abiertas",
  get_pending_transfers_summary: "Consultó transferencias pendientes",
  get_active_students_summary: "Consultó alumnas activas",
  publish_program: "Preparó publicar un programa",
  unpublish_program: "Preparó despublicar un programa",
  update_offer: "Preparó cambiar una oferta",
  create_offer: "Preparó crear una oferta",
};

export function stepLabel(toolName: string): string {
  if (STEP_LABELS[toolName]) return STEP_LABELS[toolName];
  if (toolName.startsWith("create_")) return "Creó un borrador";
  if (toolName.startsWith("edit_") || toolName.startsWith("add_") || toolName.startsWith("remove_")) return "Editó un borrador";
  return "Usó una herramienta";
}

// The stored conversation as the thread shows it: bubbles for the coach and the assistant, a muted
// line per tool the assistant used. Tool results and the system prompt are never shown.
export function toDisplayItems(messages: ChatMessage[]): DisplayItem[] {
  const items: DisplayItem[] = [];
  for (const message of messages) {
    if (message.role === "user") items.push({ kind: "user", text: message.content });
    else if (message.role === "assistant") {
      for (const call of message.toolCalls ?? []) items.push({ kind: "step", label: stepLabel(call.name) });
      if (message.content?.trim()) items.push({ kind: "assistant", text: message.content });
    }
  }
  return items;
}
