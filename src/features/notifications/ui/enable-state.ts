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

export type EnableAudience = "student" | "staff";

// The wording of the activation card per audience (push-notifications T11, T3 R3-005): students
// read "tu teléfono", staff read device wording and what their notices actually carry. The
// student copy is asserted byte for byte by the e2e (e2e/notifications.spec.ts), so it must not
// drift. The states that only explain the browser (needs-install, unsupported, denied) and the
// test-notice and failure feedback keep their shared text.
export type EnableCopy = {
  heading: string;
  unavailableBody: string;
  activateBody: string;
  activeBody: string;
  testButton: string;
};

const STUDENT_COPY: EnableCopy = {
  heading: "Avisos en tu teléfono",
  unavailableBody:
    "Los avisos a tu teléfono todavía no están disponibles. Puedes revisar todo en la bandeja de Avisos.",
  activateBody:
    "Te avisamos cuando tengas algo pendiente en tu programa. Es tu decisión: aquí puedes activarlos o apagarlos cuando quieras.",
  activeBody: "Avisos activados en este teléfono. Si dejas de llegar, actívalos de nuevo aquí.",
  testButton: "Enviar aviso de prueba",
};

const STAFF_COPY: EnableCopy = {
  heading: "Avisos en este dispositivo",
  unavailableBody:
    "Los avisos en este dispositivo todavía no están disponibles. Puedes revisar todo en la bandeja de Avisos.",
  activateBody: "Te avisamos de ventas, transferencias por validar y revisiones.",
  activeBody: "Avisos activados en este dispositivo. Si dejan de llegar, actívalos de nuevo aquí.",
  testButton: "Enviar aviso de prueba",
};

export function enableCopy(audience: EnableAudience = "student"): EnableCopy {
  return audience === "staff" ? STAFF_COPY : STUDENT_COPY;
}

// Today only carries the activation card while there is something to do there (push-notifications
// T10, L9): the user asked for the block to disappear once notices are allowed. Every other state
// (active, denied, needs-install, unsupported, and the quiet card when the server has no keys)
// still gets its explanation in Cuenta, where the Avisos section lives.
export function promptOnToday(state: EnableNoticesState): boolean {
  return state === "idle";
}
