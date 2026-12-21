"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Download } from "lucide-react";

import { Button } from "@/shared/ui/primitives/button";

import {
  detectPlatform,
  detectStandalone,
  dismissInstallGuide,
  installGuideMode,
  installSteps,
  isInstallGuideDismissed,
  type InstallPlatform,
} from "../domain/install";
import { promptInstall, readInstallPromptSnapshot, subscribeInstallPrompt } from "./install-prompt-store";

// The guide lives in the page flow at the top of the student app, never over the content or the
// bottom tabs: a fixed overlay intercepted clicks on mobile (e2e mobile-chrome failures).
const GUIDE_PLACEMENT = "mx-auto my-3 w-[calc(100%-2rem)] max-w-2xl";

function readDismissed(): boolean {
  try {
    return isInstallGuideDismissed(window.localStorage);
  } catch {
    return false;
  }
}

function writeDismissed(): void {
  try {
    dismissInstallGuide(window.localStorage);
  } catch {
    // Storage can be blocked (private modes): the guide stays dismissible for this visit.
  }
}

type GuideEnvironment = { platform: InstallPlatform; installed: boolean; dismissed: boolean };

// Browser-only signals (user agent, matchMedia, localStorage) live in an external store instead of
// component state: the server HTML stays stable and the localStorage flag cannot leak into another
// user of the same device. Read once on mount; the guide re-renders through the subscription.
let environment: GuideEnvironment | null = null;
const environmentListeners = new Set<() => void>();
const notifyEnvironment = () => environmentListeners.forEach((listener) => listener());

function loadEnvironment() {
  environment = {
    ...readEnvironment(),
    dismissed: readDismissed(),
  };
  notifyEnvironment();
}

function dismissEnvironment() {
  writeDismissed();
  if (environment) environment = { ...environment, dismissed: true };
  notifyEnvironment();
}

function readEnvironment(): { platform: InstallPlatform; installed: boolean } {
  return {
    platform: detectPlatform({
      userAgent: navigator.userAgent,
      maxTouchPoints: navigator.maxTouchPoints ?? 0,
    }),
    installed: detectStandalone({
      standaloneMedia: window.matchMedia?.("(display-mode: standalone)").matches ?? false,
      iosStandalone: (navigator as Navigator & { standalone?: boolean }).standalone === true,
    }),
  };
}

// Guided install on first entry to the signed-in app (odd/tasks/app-launch-sale.md T4, S4):
// Android/Chromium runs the browser's own install dialog when available, iOS gets the
// Compartir → Agregar a pantalla de inicio steps. It never blocks training: she can dismiss it
// (remembered in localStorage) and a small floating button brings it back.
export function InstallGuide() {
  const promptSnapshot = useSyncExternalStore(
    subscribeInstallPrompt,
    readInstallPromptSnapshot,
    () => ({ canPrompt: false, installed: false }),
  );
  const currentEnvironment = useSyncExternalStore(
    (listener) => {
      environmentListeners.add(listener);
      return () => {
        environmentListeners.delete(listener);
      };
    },
    () => environment,
    () => null,
  );
  const [revealed, setRevealed] = useState(false);
  const bannerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    loadEnvironment();
  }, []);

  const dismiss = useCallback(() => {
    dismissEnvironment();
    setRevealed(false);
  }, []);

  const install = useCallback(async () => {
    // Once accepted, `appinstalled` flips the store and the guide goes away on its own.
    const outcome = await promptInstall();
    if (outcome === "dismissed") dismiss();
  }, [dismiss]);

  const installed = Boolean(currentEnvironment?.installed) || promptSnapshot.installed;
  const mode = currentEnvironment
    ? installGuideMode({
        platform: currentEnvironment.platform,
        installed,
        // The floating button reopens the guide even though she dismissed it before.
        dismissed: currentEnvironment.dismissed && !revealed,
        canPrompt: promptSnapshot.canPrompt,
      })
    : "hidden";

  useEffect(() => {
    if (mode === "hidden") return;
    bannerRef.current?.focus({ preventScroll: true });
  }, [mode]);

  useEffect(() => {
    if (mode === "hidden") return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") dismiss();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mode, dismiss]);

  if (!currentEnvironment || installed || currentEnvironment.platform === "other") return null;

  if (mode !== "hidden") {
    const steps = installSteps(currentEnvironment.platform);
    return (
      <div
        ref={bannerRef}
        tabIndex={-1}
        role="dialog"
        aria-modal={false}
        aria-labelledby="install-guide-title"
        className={`${GUIDE_PLACEMENT} rounded-xl border bg-card p-4 shadow-raised outline-none`}
      >
        <h2 id="install-guide-title" className="font-display text-base font-bold">
          {mode === "prompt" ? "Instala Movimiento Sano en tu teléfono" : steps.title}
        </h2>
        {mode === "prompt" ? (
          <p className="mt-1 text-sm text-muted-foreground">Se abrirá como cualquier otra app de tu celular.</p>
        ) : (
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
            {steps.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        )}
        <div className="mt-3 flex justify-end gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={dismiss}>
            Ahora no
          </Button>
          {mode === "prompt" && (
            <Button type="button" size="sm" onClick={install}>
              <Download aria-hidden={true} data-icon="inline-start" />
              Instalar app
            </Button>
          )}
        </div>
      </div>
    );
  }

  // She dismissed the guide: a small in-flow way back in, without asking her every visit.
  return (
    <div className={GUIDE_PLACEMENT}>
      <Button type="button" variant="secondary" size="sm" onClick={() => setRevealed(true)}>
        <Download aria-hidden={true} data-icon="inline-start" />
        Instalar app
      </Button>
    </div>
  );
}
