"use client";

import { BellRingIcon } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { detectPlatform, detectStandalone } from "@/features/install/domain/install";
import { InstallGuide } from "@/features/install/ui/install-guide";
import { Button } from "@/shared/ui/primitives/button";
import { Card, CardContent } from "@/shared/ui/primitives/card";

import { base64UrlToBytes, subscriptionRegistration } from "../domain/subscription";
import { enableNoticesState, promptOnToday, type EnableNoticesState } from "./enable-state";
import { registerPushSubscriptionAction, sendTestNoticeAction } from "./actions";

// Turning notices on for this phone (push-notifications S5). The VAPID public key arrives as a
// prop, read server-side per request (never NEXT_PUBLIC_*). The first press runs inside the click
// handler so iOS Safari keeps the user gesture for requestPermission.
// `placement` (push-notifications T10, L9): on "today" the card renders nothing unless the device
// can still be activated (idle) — granted, denied, awaiting an install, an unsupported browser or
// a server without keys leave no empty block on her home; those states keep their card in Cuenta
// ("account", the default). On Today the card disappears at once after a successful activation:
// the state flips to "active" in this mount, no reload.
export function EnableNotifications({
  publicKey,
  placement = "account",
}: {
  publicKey: string | null;
  placement?: "today" | "account";
}) {
  const [state, setState] = useState<EnableNoticesState | "checking">("checking");
  const [busy, setBusy] = useState(false);
  const [sentTest, setSentTest] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!publicKey) return;
    let cancelled = false;
    const read = async () => {
      const supported = typeof Notification !== "undefined" && "serviceWorker" in navigator;
      const permission = supported ? Notification.permission : "unknown";
      const platform = detectPlatform({
        userAgent: navigator.userAgent,
        maxTouchPoints: navigator.maxTouchPoints ?? 0,
      });
      const installed = detectStandalone({
        standaloneMedia: window.matchMedia?.("(display-mode: standalone)").matches ?? false,
        iosStandalone: (navigator as Navigator & { standalone?: boolean }).standalone === true,
      });
      // A device that already subscribed re-registers quietly: a shared phone's last sign-in owns
      // the endpoint, the same rule the registration RPC applies. It only counts as active when
      // the server confirms this account's registration (R3-001): a browser subscription alone can
      // still belong to the previous sign-in, and then nobody could press "Activar" again.
      let subscribed = false;
      if (supported) {
        try {
          const registration = await navigator.serviceWorker.getRegistration();
          const existing = (await registration?.pushManager.getSubscription()) ?? null;
          if (existing && !cancelled) {
            const keys = subscriptionRegistration(existing);
            const registered = keys
              ? await registerPushSubscriptionAction(keys, navigator.userAgent)
              : null;
            subscribed = registered?.status === "registered";
          }
        } catch {
          // Without a subscription state she can still press the button.
        }
      }
      if (!cancelled) setState(enableNoticesState({ supported, platform, installed, permission, subscribed }));
    };
    void read();
    return () => {
      cancelled = true;
    };
  }, [publicKey]);

  const activate = useCallback(async () => {
    if (!publicKey) return;
    setFailed(false);
    setBusy(true);
    try {
      // First thing inside the gesture, so the browser keeps allowing the prompt.
      if (Notification.permission === "default") {
        const asked = await Notification.requestPermission();
        if (asked === "denied") {
          setState("denied");
          return;
        }
      }
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: base64UrlToBytes(publicKey),
      });
      const keys = subscriptionRegistration(subscription);
      if (!keys) throw new Error("the browser gave an incomplete subscription");
      const outcome = await registerPushSubscriptionAction(keys, navigator.userAgent);
      if (outcome.status !== "registered") throw new Error("the device could not be registered");
      setState("active");
    } catch {
      // The subscription may exist even if a step failed: re-read instead of guessing.
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }, [publicKey]);

  const sendTest = useCallback(async () => {
    setSentTest(false);
    setFailed(false);
    setBusy(true);
    try {
      const outcome = await sendTestNoticeAction();
      if (outcome.status !== "sent") throw new Error("test notice failed");
      setSentTest(true);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }, []);

  // Without the VAPID keys configured on the server the card stays quiet: notices still land in
  // the inbox, there is just nothing to subscribe this phone to yet. On Today that quiet note is
  // no reason to keep a block on her home.
  if (!publicKey) {
    if (placement === "today") return null;
    return (
      <Card>
        <CardContent className="flex flex-col gap-2">
          <h2 className="flex items-center gap-2 text-xl">
            <BellRingIcon aria-hidden="true" className="size-5" />
            Avisos en tu teléfono
          </h2>
          <p className="text-sm text-muted-foreground">
            Los avisos a tu teléfono todavía no están disponibles. Puedes revisar todo en la bandeja
            de Avisos.
          </p>
        </CardContent>
      </Card>
    );
  }

  if (state === "checking") return null;

  if (placement === "today" && !promptOnToday(state)) return null;

  return (
    <Card>
      <CardContent className="flex flex-col gap-3">
        <h2 className="flex items-center gap-2 text-xl">
          <BellRingIcon aria-hidden="true" className="size-5" />
          Avisos en tu teléfono
        </h2>

        {state === "needs-install" ? (
          <>
            <p className="text-sm text-muted-foreground">
              Para recibir avisos en tu iPhone, primero instala Movimiento Sano en tu pantalla de
              inicio.
            </p>
            <InstallGuide variant="auth" />
          </>
        ) : null}

        {state === "unsupported" ? (
          <p className="text-sm text-muted-foreground">
            Este navegador no puede recibir avisos. Puedes entrar a la app con Chrome en tu Android
            o Safari en tu iPhone.
          </p>
        ) : null}

        {state === "denied" ? (
          <p className="text-sm text-muted-foreground">
            Bloqueaste los avisos en este navegador. Para volver a activarlos, abre la información
            del sitio (el candado junto a la dirección) y permite las notificaciones de
            Movimiento Sano.
          </p>
        ) : null}

        {state === "idle" ? (
          <>
            <p className="text-sm text-muted-foreground">
              Te avisamos cuando tengas algo pendiente en tu programa. Es tu decisión: aquí puedes
              activarlos o apagarlos cuando quieras.
            </p>
            <Button type="button" size="lg" onClick={activate} disabled={busy}>
              Activar avisos en este teléfono
            </Button>
          </>
        ) : null}

        {state === "active" ? (
          <>
            <p className="text-sm text-muted-foreground">
              Avisos activados en este teléfono. Si dejas de llegar, actívalos de nuevo aquí.
            </p>
            <Button type="button" variant="secondary" onClick={sendTest} disabled={busy}>
              Enviar aviso de prueba
            </Button>
          </>
        ) : null}

        {sentTest ? (
          <p role="status" className="text-sm text-muted-foreground">
            Te enviamos un aviso de prueba. Llega en unos segundos.
          </p>
        ) : null}

        {failed ? (
          <p role="alert" className="text-sm text-destructive">
            No pudimos hacerlo ahora. Revisa tu conexión e intenta de nuevo.
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
