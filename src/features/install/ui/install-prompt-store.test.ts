import { describe, expect, it } from "vitest";

import {
  promptInstall,
  readInstallPromptSnapshot,
  subscribeInstallPrompt,
  watchInstallEvents,
} from "./install-prompt-store";

// `beforeinstallprompt` arrives as a normal Event the page may call prompt() on; this fakes the
// browser's shape (prompt(), userChoice promise) without jsdom.
function installPromptEvent(outcome: "accepted" | "dismissed") {
  const event = new Event("beforeinstallprompt") as Event & {
    prompt: () => Promise<void>;
    userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
  };
  event.prompt = () => Promise.resolve();
  event.userChoice = Promise.resolve({ outcome });
  return event;
}

function fakeTarget() {
  const handlers = new Map<string, (event: Event) => void>();
  return {
    addEventListener: (type: string, handler: (event: Event) => void) => void handlers.set(type, handler),
    removeEventListener: (type: string) => void handlers.delete(type),
    dispatch: (event: Event) => handlers.get(event.type)?.(event),
  };
}

describe("install prompt store", () => {
  it("reports no prompt and not installed before any browser event", () => {
    expect(readInstallPromptSnapshot()).toEqual({ canPrompt: false, installed: false });
  });

  it("captures beforeinstallprompt: preventDefault, canPrompt true and subscribers notified", () => {
    const target = fakeTarget();
    const stop = watchInstallEvents(target);
    const seen: unknown[] = [];
    const stopListening = subscribeInstallPrompt(() => seen.push(readInstallPromptSnapshot()));

    const event = installPromptEvent("accepted");
    let prevented = false;
    event.preventDefault = () => {
      prevented = true;
    };
    target.dispatch(event);

    expect(prevented).toBe(true);
    expect(readInstallPromptSnapshot()).toEqual({ canPrompt: true, installed: false });
    expect(seen).toHaveLength(1);
    stopListening();
    stop();
  });

  it("promptInstall runs the captured prompt, answers its choice and clears the event", async () => {
    const target = fakeTarget();
    const stop = watchInstallEvents(target);
    const event = installPromptEvent("dismissed");
    let prompted = false;
    event.prompt = () => {
      prompted = true;
      return Promise.resolve();
    };
    target.dispatch(event);

    await expect(promptInstall()).resolves.toBe("dismissed");
    expect(prompted).toBe(true);
    expect(readInstallPromptSnapshot().canPrompt).toBe(false);
    stop();
  });

  it("promptInstall without a captured event does nothing", async () => {
    await expect(promptInstall()).resolves.toBeNull();
  });

  it("marks the app installed on appinstalled and drops the pending prompt", () => {
    const target = fakeTarget();
    const stop = watchInstallEvents(target);
    target.dispatch(installPromptEvent("accepted"));
    expect(readInstallPromptSnapshot()).toEqual({ canPrompt: true, installed: false });

    target.dispatch(new Event("appinstalled"));
    expect(readInstallPromptSnapshot()).toEqual({ canPrompt: false, installed: true });
    stop();
  });

  it("keeps the same snapshot object while nothing changes (useSyncExternalStore needs a stable identity)", () => {
    const before = readInstallPromptSnapshot();
    expect(readInstallPromptSnapshot()).toBe(before);

    const target = fakeTarget();
    const stop = watchInstallEvents(target);
    target.dispatch(installPromptEvent("accepted"));
    const afterPrompt = readInstallPromptSnapshot();
    expect(afterPrompt).not.toBe(before);
    expect(readInstallPromptSnapshot()).toBe(afterPrompt);

    target.dispatch(new Event("appinstalled"));
    expect(readInstallPromptSnapshot()).not.toBe(afterPrompt);
    stop();
  });
});
