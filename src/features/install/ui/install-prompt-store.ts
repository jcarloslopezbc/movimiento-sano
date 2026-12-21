"use client";

// Android/Chromium hands the install prompt to the page through `beforeinstallprompt`. The event
// can fire before React hydration finishes, so the listeners attach when this module loads in the
// browser (the watcher in the root layout imports it) instead of inside an effect.
export type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

export type InstallPromptSnapshot = { canPrompt: boolean; installed: boolean };

let captured: BeforeInstallPromptEvent | null = null;
let installed = false;
// `useSyncExternalStore` compares snapshots by identity: keep one cached object and replace it
// only when the prompt or installed state really changes (review finding R3-001).
let snapshot: InstallPromptSnapshot = { canPrompt: false, installed: false };
const listeners = new Set<() => void>();

const notify = () => listeners.forEach((listener) => listener());

function updateSnapshot() {
  const canPrompt = captured !== null;
  if (snapshot.canPrompt === canPrompt && snapshot.installed === installed) return;
  snapshot = { canPrompt, installed };
  notify();
}

function onBeforeInstallPrompt(browserEvent: Event) {
  // Suppress the browser's own mini-infobar: the guide is the way she installs.
  browserEvent.preventDefault();
  captured = browserEvent as BeforeInstallPromptEvent;
  updateSnapshot();
}

function onAppInstalled() {
  installed = true;
  captured = null;
  updateSnapshot();
}

export function watchInstallEvents(target: Pick<Window, "addEventListener" | "removeEventListener"> = window): () => void {
  target.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
  target.addEventListener("appinstalled", onAppInstalled);
  return () => {
    target.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    target.removeEventListener("appinstalled", onAppInstalled);
  };
}

export function readInstallPromptSnapshot(): InstallPromptSnapshot {
  return snapshot;
}

export function subscribeInstallPrompt(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

// Runs the browser's install dialog once; after it the event cannot be reused.
export async function promptInstall(): Promise<"accepted" | "dismissed" | null> {
  const event = captured;
  if (!event) return null;
  captured = null;
  updateSnapshot();
  await event.prompt();
  const { outcome } = await event.userChoice;
  return outcome;
}

// Attach on load in the browser: waiting for a component effect can miss the event.
if (typeof window !== "undefined") watchInstallEvents();
