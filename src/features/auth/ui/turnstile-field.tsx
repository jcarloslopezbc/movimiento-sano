"use client";

import { useEffect, useRef, useState } from "react";

// Cloudflare Turnstile widget (odd/tasks/e16-turnstile.md S1), rendered explicitly
// (https://developers.cloudflare.com/turnstile/get-started/client-side-rendering/). It adds the
// hidden `cf-turnstile-response` field to the surrounding form. A token is valid once, so the widget
// starts over after every submit.

type Turnstile = {
  render(container: HTMLElement, options: Record<string, unknown>): string;
  reset(widgetId: string): void;
  remove(widgetId: string): void;
};

declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

const SCRIPT_URL = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
let loading: Promise<Turnstile> | null = null;

function loadTurnstile(): Promise<Turnstile> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT_URL;
    script.async = true;
    // A failed load is forgotten, so the next widget (another step, or a retry) tries again.
    const fail = () => {
      loading = null;
      script.remove();
      reject(new Error("Turnstile did not load"));
    };
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : fail());
    script.onerror = fail;
    document.head.appendChild(script);
  });
  return loading;
}

// `onReadyChange` must be stable (a state setter): a new function would render a new widget.
export function TurnstileField({ siteKey, onReadyChange }: { siteKey: string; onReadyChange: (ready: boolean) => void }) {
  const container = useRef<HTMLDivElement>(null);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    const element = container.current;
    if (!element) return;
    // A new widget (first render or another step of the form) has no token yet.
    onReadyChange(false);
    let widgetId: string | undefined;
    let cancelled = false;
    const form = element.closest("form");
    // After the form sent its token: a fresh one for the next submit.
    const restart = () =>
      setTimeout(() => {
        if (widgetId && window.turnstile) {
          onReadyChange(false);
          window.turnstile.reset(widgetId);
        }
      }, 0);

    loadTurnstile().then(
      (turnstile) => {
        if (cancelled) return;
        widgetId = turnstile.render(element, {
          sitekey: siteKey,
          language: "es",
          size: "flexible",
          callback: () => onReadyChange(true),
          "expired-callback": () => onReadyChange(false),
          "error-callback": () => onReadyChange(false),
        });
      },
      () => {
        if (!cancelled) setUnavailable(true);
      },
    );
    form?.addEventListener("submit", restart);
    return () => {
      cancelled = true;
      form?.removeEventListener("submit", restart);
      if (widgetId) window.turnstile?.remove(widgetId);
    };
  }, [siteKey, onReadyChange]);

  return (
    <>
      <div ref={container} className="min-h-[65px]" />
      {unavailable ? (
        <p role="alert" className="text-sm font-semibold text-destructive">
          No pudimos cargar la verificación de seguridad. Revisa tu conexión o desactiva el bloqueador de contenido y recarga la página.
        </p>
      ) : null}
    </>
  );
}
