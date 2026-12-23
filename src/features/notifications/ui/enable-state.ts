// Which state the activation card shows (push-notifications S5). Pure so the rules are testable
// outside the browser; the component only reads the browser's signals and applies this.

import type { InstallPlatform } from "@/features/install/domain/install";

export type EnableNoticesInput = {
  // "Notification" exists and a service worker can be reached.
  supported: boolean;
  platform: InstallPlatform;
  installed: boolean;
  permission: NotificationPermission | "unknown";
  subscribed: boolean;
};

export type EnableNoticesState = "needs-install" | "unsupported" | "denied" | "active" | "idle";

export function enableNoticesState(input: EnableNoticesInput): EnableNoticesState {
  // iOS pushes only from the installed PWA (iOS 16.4+), and often without any Notification API in
  // the browser: the install guide is the answer before anything else.
  if (input.platform === "ios" && !input.installed) return "needs-install";
  if (!input.supported) return "unsupported";
  if (input.permission === "denied") return "denied";
  if (input.subscribed) return "active";
  return "idle";
}

// Today only carries the activation card while there is something to do there (push-notifications
// T10, L9): the user asked for the block to disappear once notices are allowed. Every other state
// (active, denied, needs-install, unsupported, and the quiet card when the server has no keys)
// still gets its explanation in Cuenta, where the Avisos section lives.
export function promptOnToday(state: EnableNoticesState): boolean {
  return state === "idle";
}
