import type { AlertRepository, DashboardSource } from "@/features/alerts/application/ports";
import type { ContentRepository, VideoLibrary } from "@/features/program/application/ports";

import type { AssistantTool } from "../application/ports";
import { confirmTools } from "./confirm-tools";
import { draftTools } from "./draft-tools";
import { readTools } from "./read-tools";

// Everything the tools reach, request-scoped under the signed-in staff member (RLS checks again).
export type AssistantToolDeps = {
  content: ContentRepository;
  // Bunny library; null when the server has no API key.
  library: VideoLibrary | null;
  alerts: Pick<AlertRepository, "list">;
  dashboard: Pick<DashboardSource, "activeStudents" | "pendingTransfers">;
  today(): string;
};

// The assistant's toolbox (S5, S6): queries, drafts and confirm-kind changes over the admin use
// cases. Confirming transfers and manual grants are deliberately absent.
export function buildAssistantTools(deps: AssistantToolDeps): AssistantTool[] {
  return [...readTools(deps), ...draftTools(deps), ...confirmTools(deps)];
}
