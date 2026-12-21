"use client";

import "./install-prompt-store";

// Rendered in the root layout only so the install listeners of install-prompt-store load on every
// page. The listeners attach at that module's scope (guarded for the server), which is earlier
// than any component effect: `beforeinstallprompt` can fire before hydration finishes.
export function InstallPromptWatcher() {
  return null;
}
