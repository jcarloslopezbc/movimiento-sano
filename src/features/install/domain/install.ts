// Install guidance rules (odd/tasks/app-launch-sale.md T4, S4): detect whether the app already
// runs installed/standalone, which phone platform and browser she is on, whether she is inside an
// in-app browser (where installing is not possible), and what the guide shows. Pure so they are
// testable outside the browser.

export type InstallPlatform = "ios" | "android" | "other";

// Which browser she is using: decides the menu labels of the steps. On iOS only Safari can
// install the standalone app, so other iOS browsers are sent to Safari first.
export type InstallBrowser = "safari" | "chrome" | "firefox" | "samsung" | "other";

export type InstallContext = {
  platform: InstallPlatform;
  browser: InstallBrowser;
  inApp: boolean;
};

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

// In-app browsers (Instagram, Facebook, WhatsApp, TikTok, Gmail, Android WebView…) cannot install
// the app: the guide first sends her to Safari or Chrome (decision 2026-12-21).
const IN_APP_BROWSER =
  /Instagram|FBAN|FBAV|FB_IAB|FBIOS|FBForiPhone|Messenger|WhatsApp|TikTok|musical_ly|BytedanceWebview|ByteDance|\bLine\/|\bGmail\/|\bGSA\/|Snapchat|Twitter|MicroMessenger|; wv\)|\bWebView\b/i;

export function detectInAppBrowser(userAgent: string | null): boolean {
  return IN_APP_BROWSER.test(userAgent ?? "");
}

export function detectBrowser(
  userAgent: string | null,
  platform: InstallPlatform = detectPlatform({ userAgent }),
): InstallBrowser {
  const ua = userAgent ?? "";
  if (platform === "ios") {
    // iOS Chrome/Firefox/Edge/Opera all carry Safari/ in their user agent, so check them first.
    if (/CriOS/.test(ua)) return "chrome";
    if (/FxiOS/.test(ua)) return "firefox";
    if (/EdgiOS|OPiOS|Chrome/.test(ua)) return "other";
    if (/Safari\//.test(ua)) return "safari";
    return "other";
  }
  if (platform === "android") {
    if (/SamsungBrowser/.test(ua)) return "samsung";
    if (/Firefox|FxiOS/.test(ua)) return "firefox";
    if (/Chrome|CriOS|EdgA|OPR/.test(ua)) return "chrome";
    return "other";
  }
  return "other";
}

export function detectInstallContext(hints: {
  userAgent: string | null;
  maxTouchPoints?: number | null;
}): InstallContext {
  const platform = detectPlatform(hints);
  return {
    platform,
    browser: detectBrowser(hints.userAgent, platform),
    inApp: detectInAppBrowser(hints.userAgent),
  };
}

// How the guide is rendered: the browser's own install dialog (Android/Chromium once
// `beforeinstallprompt` was captured), the steps, a small entry button, or nothing. The app shell
// shows the guide on its own; login and sign-up keep it collapsed until she asks for it (iOS) and
// show the card only when the native install dialog is available.
export type InstallVariant = "app" | "auth";
export type InstallPresentation = "hidden" | "prompt" | "steps" | "compact";

export function installGuidePresentation(input: {
  variant: InstallVariant;
  platform: InstallPlatform;
  installed: boolean;
  dismissed: boolean;
  canPrompt: boolean;
  revealed: boolean;
}): InstallPresentation {
  if (input.installed || input.platform === "other") return "hidden";
  const canPrompt = input.canPrompt && input.platform === "android";
  if (input.variant === "app") {
    if (input.dismissed && !input.revealed) return "compact";
    return canPrompt ? "prompt" : "steps";
  }
  if (canPrompt && (!input.dismissed || input.revealed)) return "prompt";
  if (input.revealed) return "steps";
  return "compact";
}

export type InstallSteps = { title: string; steps: string[] };

// Platforms without a specific menu get the generic browser steps.
const OPEN_IN_SAFARI_STEPS = [
  "Abre el menú de tu navegador y toca Compartir.",
  "Elige Abrir en Safari.",
  "En Safari, toca Compartir y luego Agregar a pantalla de inicio.",
];

export function installSteps(
  platform: InstallPlatform,
  context: { browser?: InstallBrowser; inApp?: boolean } = {},
): InstallSteps {
  const browser = context.browser ?? (platform === "ios" ? "safari" : "other");
  // Inside Instagram/WhatsApp/WebView the install option does not exist: open the real browser first.
  if (context.inApp) {
    if (platform === "ios") {
      return {
        title: "Abre Movimiento Sano en Safari para instalarla",
        steps: [
          "Toca ••• o Compartir, arriba de la pantalla.",
          "Elige Abrir en Safari.",
          "En Safari, toca Compartir y luego Agregar a pantalla de inicio.",
        ],
      };
    }
    // Chrome is the common case, but some Android phones (AOSP, de-Googled) have no Chrome: name
    // any browser she has instead of dead-ending on "open in Chrome".
    return {
      title: "Abre Movimiento Sano en tu navegador para instalarla",
      steps: [
        "Toca el menú (⋮), arriba a la derecha.",
        "Elige Abrir en el navegador (Chrome o el que tengas).",
        "Ya en el navegador, regresa a esta página y toca Instalar app.",
      ],
    };
  }
  if (platform === "ios") {
    if (browser !== "safari") {
      // Only Safari on iOS installs the standalone app (and its offline copy and notifications).
      return {
        title: "Abre Movimiento Sano en Safari para instalarla",
        steps: OPEN_IN_SAFARI_STEPS,
      };
    }
    return {
      title: "Agrega Movimiento Sano a tu pantalla de inicio",
      steps: [
        "Toca el botón de Compartir en la barra de Safari.",
        "Elige Agregar a pantalla de inicio.",
        "Confirma con Agregar.",
      ],
    };
  }
  if (browser === "samsung") {
    return {
      title: "Instala Movimiento Sano en tu teléfono",
      steps: [
        "Toca el menú (☰), abajo a la derecha.",
        "Elige Agregar página a y luego Pantalla de inicio.",
        "Confirma con Agregar.",
      ],
    };
  }
  if (browser === "firefox") {
    return {
      title: "Instala Movimiento Sano en tu teléfono",
      steps: [
        "Toca el menú (⋮), arriba a la derecha.",
        "Elige Agregar a pantalla de inicio.",
        "Confirma la instalación.",
      ],
    };
  }
  if (browser === "chrome") {
    return {
      title: "Instala Movimiento Sano en tu teléfono",
      steps: [
        "Toca el menú (⋮), arriba a la derecha.",
        "Elige Instalar aplicación o Agregar a pantalla de inicio.",
        "Confirma la instalación.",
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
