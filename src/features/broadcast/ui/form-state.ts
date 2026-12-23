// Non-action state shared by the message composer and its server actions (push-notifications
// T9b: S3). Kept outside the "use server" module: Next only allows async functions to be
// exported from a server-actions file.

export const BROADCAST_PATH = "/admin/mensajes";

export type BroadcastFormState = {
  status: "idle" | "saved" | "error";
  message?: string;
  fieldErrors?: Record<string, string>;
  values?: Record<string, string>;
};

export const IDLE: BroadcastFormState = { status: "idle" };

export type PreviewResult = { count: number; label: string } | { error: string };
