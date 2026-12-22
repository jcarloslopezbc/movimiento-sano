"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Download } from "lucide-react";

import { Button } from "@/shared/ui/primitives/button";

import {
  detectInstallContext,
  detectStandalone,
  dismissInstallGuide,
  installGuidePresentation,
  installSteps,
  isInstallGuideDismissed,
  type InstallBrowser,
  type InstallPlatform,
  type InstallVariant,
} from "../domain/install";
import { promptInstall, readInstallPromptSnapshot, subscribeInstallPrompt } from "./install-prompt-store";

// The guide lives in the page flow at the top of the student app, never over the content or the
// bottom tabs: a fixed overlay intercepted clicks on mobile (e2e mobile-chrome failures).
const GUIDE_PLACEMENT = "mx-auto my-3 w-[calc(100%-2rem)] max-w-2xl";
// Inside the login/sign-up card the guide sits below the form, compact, so it never pushes the
// main action out of the first screen.
const AUTH_CARD = "rounded-lg border bg-muted/40 p-4";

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

type GuideEnvironment = {
  platform: InstallPlatform;
  browser: InstallBrowser;
  inApp: boolean;
  installed: boolean;
  dismissed: boolean;
};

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

function readEnvironment(): Omit<GuideEnvironment, "dismissed"> {
  const userAgent = navigator.userAgent;
  const context = detectInstallContext({
    userAgent,
    maxTouchPoints: navigator.maxTouchPoints ?? 0,
  });
  return {
    ...context,
    installed: detectStandalone({
      standaloneMedia: window.matchMedia?.("(display-mode: standalone)").matches ?? false,
      iosStandalone: (navigator as Navigator & { standalone?: boolean }).standalone === true,
    }),
  };
}

// Guided install (odd/tasks/app-launch-sale.md T4, S4): Android/Chromium runs the browser's own
// install dialog when available; iOS (and Android without the prompt event) gets the steps of her
// browser, or "open in Safari/Chrome" when she is inside an in-app browser. In the app shell it
// opens on its own (dismissible, remembered in localStorage); at login/sign-up it starts as a
// small button except on Android when the native dialog is ready.
export function InstallGuide({ variant = "app" }: { variant?: InstallVariant }) {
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
  const presentation = currentEnvironment
    ? installGuidePresentation({
        variant,
        platform: currentEnvironment.platform,
        installed,
        dismissed: currentEnvironment.dismissed,
        canPrompt: promptSnapshot.canPrompt,
        revealed,
      })
    : "hidden";
  const showingCard = presentation === "prompt" || presentation === "steps";

  useEffect(() => {
    // In the app shell the banner announces itself: move focus into it. At login/sign-up it sits
    // below the form and must not steal focus from the fields.
    if (variant !== "app" || !showingCard) return;
    bannerRef.current?.focus({ preventScroll: true });
  }, [variant, showingCard]);

  useEffect(() => {
    if (!showingCard) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") dismiss();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showingCard, dismiss]);

  if (!currentEnvironment || installed || presentation === "hidden") return null;

  const steps = installSteps(currentEnvironment.platform, {
    browser: currentEnvironment.browser,
    inApp: currentEnvironment.inApp,
  });

  if (showingCard) {
    return (
      <div
        ref={bannerRef}
        tabIndex={-1}
        role="dialog"
        aria-modal={false}
        aria-labelledby="install-guide-title"
        className={
          variant === "auth"
            ? AUTH_CARD
            : `${GUIDE_PLACEMENT} rounded-xl border bg-card p-4 shadow-raised outline-none`
        }
      >
        <h2 id="install-guide-title" className="font-display text-base font-bold">
          {presentation === "prompt" ? "Instala Movimiento Sano en tu teléfono" : steps.title}
        </h2>
        {presentation === "prompt" ? (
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
          {presentation === "prompt" && (
            <Button type="button" size="sm" onClick={install}>
              <Download aria-hidden={true} data-icon="inline-start" />
              Instalar app
            </Button>
          )}
        </div>
      </div>
    );
  }

  // Compact entry: at login/sign-up she taps it to open the guide; in the app shell it is the way
  // back in after she dismissed the guide, without asking her again on every visit.
  if (variant === "auth") {
    return (
      <div className="flex justify-center">
        <Button type="button" variant="outline" size="touch" onClick={() => setRevealed(true)}>
          <Download aria-hidden={true} data-icon="inline-start" />
          Instalar app
        </Button>
      </div>
    );
  }

  return (
    <div className={GUIDE_PLACEMENT}>
      <Button type="button" variant="secondary" size="sm" onClick={() => setRevealed(true)}>
        <Download aria-hidden={true} data-icon="inline-start" />
        Instalar app
      </Button>
    </div>
  );
}
