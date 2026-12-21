// Install guidance rules (odd/tasks/app-launch-sale.md T4, S4): detect whether the app already
// runs installed/standalone, which phone platform she is on, and what the guide shows. Pure so
// they are testable outside the browser.

export type InstallPlatform = "ios" | "android" | "other";

export function detectPlatform(hints: { userAgent: string | null; maxTouchPoints?: number | null }): InstallPlatform {
  const userAgent = hints.userAgent ?? "";
  if (/iPad|iPhone|iPod/.test(userAgent)) return "ios";
  // iPadOS 13+ asks for the desktop site: it reports a Mac user agent with touch support.
  if (/Macintosh/.test(userAgent) && (hints.maxTouchPoints ?? 0) > 1) return "ios";
  if (/Android/.test(userAgent)) return "android";
  return "other";
}

export function detectStandalone(hints: {
  standaloneMedia: boolean | null;
  iosStandalone: boolean | null;
}): boolean {
  return Boolean(hints.standaloneMedia || hints.iosStandalone);
}

export type InstallGuideMode = "hidden" | "prompt" | "steps";

// What the first-entry guide offers: the browser's own install prompt (Android/Chromium once
// `beforeinstallprompt` was captured), the manual steps, or nothing. It never blocks training:
// dismissal is remembered and an installed app never sees it again.
export function installGuideMode(input: {
  platform: InstallPlatform;
  installed: boolean;
  dismissed: boolean;
  canPrompt: boolean;
}): InstallGuideMode {
  if (input.installed || input.dismissed || input.platform === "other") return "hidden";
  return input.canPrompt && input.platform === "android" ? "prompt" : "steps";
}

export type InstallSteps = { title: string; steps: string[] };

export function installSteps(platform: InstallPlatform): InstallSteps {
  if (platform === "ios") {
    return {
      title: "Agrega Movimiento Sano a tu pantalla de inicio",
      steps: [
        "Toca el botón de Compartir en la barra de Safari.",
        "Elige Agregar a pantalla de inicio.",
        "Confirma con Agregar.",
      ],
    };
  }
  return {
    title: "Instala Movimiento Sano en tu teléfono",
    steps: [
      "Abre el menú del navegador (los tres puntos, arriba a la derecha).",
      "Elige Instalar aplicación o Agregar a pantalla de inicio.",
      "Confirma la instalación.",
    ],
  };
}

// Dismissal is remembered in localStorage so the guide does not nag her on every visit.
export const INSTALL_DISMISS_KEY = "ms.install-guide-dismissed";

export function isInstallGuideDismissed(storage: { getItem: (key: string) => string | null }): boolean {
  return storage.getItem(INSTALL_DISMISS_KEY) === "1";
}

export function dismissInstallGuide(storage: { setItem: (key: string, value: string) => void }): void {
  storage.setItem(INSTALL_DISMISS_KEY, "1");
}
