import { describe, expect, it } from "vitest";

import {
  detectBrowser,
  detectInAppBrowser,
  detectInstallContext,
  detectPlatform,
  detectStandalone,
  dismissInstallGuide,
  installGuidePresentation,
  installSteps,
  isInstallGuideDismissed,
} from "./install";

const IOS_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
const IPAD_UA =
  "Mozilla/5.0 (iPad; CPU OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1";
const IOS_CHROME_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0.6099.119 Mobile/15E148 Safari/604.1";
const IOS_FIREFOX_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/121.0 Mobile/15E148 Safari/605.1.15";
const IOS_INSTAGRAM_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 300.0.0.0.0 (iPhone14,5; iOS 17_0; es_MX; es; scale=3.00; 1284x2778; 500000000)";
const ANDROID_UA =
  "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";
const ANDROID_FIREFOX_UA =
  "Mozilla/5.0 (Android 13; Mobile; rv:121.0) Gecko/121.0 Firefox/121.0";
const ANDROID_SAMSUNG_UA =
  "Mozilla/5.0 (Linux; Android 13; SM-S901B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/23.0 Chrome/115.0.0.0 Mobile Safari/537.36";
const ANDROID_WEBVIEW_UA =
  "Mozilla/5.0 (Linux; Android 13; Pixel 7 Build/TQ3A.230805.001; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.0.0 Mobile Safari/537.36";
const ANDROID_WHATSAPP_UA =
  "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36 WhatsApp/2.23.24.79";
const DESKTOP_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

describe("detectPlatform", () => {
  it("detects iOS from iPhone and iPad user agents", () => {
    expect(detectPlatform({ userAgent: IOS_UA })).toBe("ios");
    expect(detectPlatform({ userAgent: IPAD_UA })).toBe("ios");
  });

  it("detects iPadOS when it asks for the desktop site: Mac user agent with touch", () => {
    expect(detectPlatform({ userAgent: DESKTOP_UA, maxTouchPoints: 5 })).toBe("ios");
  });

  it("detects Android from the user agent", () => {
    expect(detectPlatform({ userAgent: ANDROID_UA })).toBe("android");
  });

  it("returns other for desktops, watches and empty user agents", () => {
    expect(detectPlatform({ userAgent: DESKTOP_UA, maxTouchPoints: 0 })).toBe("other");
    expect(detectPlatform({ userAgent: "Mozilla/5.0 (X11; Linux) Chrome/120" })).toBe("other");
    expect(detectPlatform({ userAgent: "" })).toBe("other");
    expect(detectPlatform({ userAgent: null })).toBe("other");
  });
});

describe("detectStandalone", () => {
  it("is installed when the display-mode media query matches (Android and installed desktop PWAs)", () => {
    expect(detectStandalone({ standaloneMedia: true, iosStandalone: null })).toBe(true);
  });

  it("is installed when navigator.standalone is true (iOS home screen web app)", () => {
    expect(detectStandalone({ standaloneMedia: false, iosStandalone: true })).toBe(true);
  });

  it("is not installed in a normal browser tab", () => {
    expect(detectStandalone({ standaloneMedia: false, iosStandalone: null })).toBe(false);
    expect(detectStandalone({ standaloneMedia: false, iosStandalone: false })).toBe(false);
  });
});

describe("detectInAppBrowser", () => {
  it("detects the usual in-app browsers (Instagram, WhatsApp, Android WebView)", () => {
    expect(detectInAppBrowser(IOS_INSTAGRAM_UA)).toBe(true);
    expect(detectInAppBrowser(ANDROID_WEBVIEW_UA)).toBe(true);
    expect(detectInAppBrowser(ANDROID_WHATSAPP_UA)).toBe(true);
  });

  it("does not flag the real phone browsers", () => {
    expect(detectInAppBrowser(IOS_UA)).toBe(false);
    expect(detectInAppBrowser(IOS_CHROME_UA)).toBe(false);
    expect(detectInAppBrowser(ANDROID_UA)).toBe(false);
    expect(detectInAppBrowser(ANDROID_FIREFOX_UA)).toBe(false);
    expect(detectInAppBrowser(ANDROID_SAMSUNG_UA)).toBe(false);
    expect(detectInAppBrowser(DESKTOP_UA)).toBe(false);
    expect(detectInAppBrowser(null)).toBe(false);
  });

  it("recognizes the in-app browser labels one by one", () => {
    const labels = [
      "Instagram 300.0.0.0.0",
      "[FBAN/FBIOS;FBAV/446.0.0.35.108]",
      "WhatsApp/2.23.24.79",
      "musical_ly_32.5.4 BytedanceWebview/d8a21c6",
      "Gmail/6.0.231217",
      "GSA/300.0.0.0",
    ];
    for (const label of labels) {
      expect(detectInAppBrowser(`Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 ${label}`), label).toBe(true);
    }
  });
});

describe("detectBrowser", () => {
  it("names Safari on iOS and Chrome/Firefox on iOS", () => {
    expect(detectBrowser(IOS_UA)).toBe("safari");
    expect(detectBrowser(IPAD_UA)).toBe("safari");
    expect(detectBrowser(IOS_CHROME_UA)).toBe("chrome");
    expect(detectBrowser(IOS_FIREFOX_UA)).toBe("firefox");
  });

  it("names Chrome, Firefox and Samsung Internet on Android", () => {
    expect(detectBrowser(ANDROID_UA)).toBe("chrome");
    expect(detectBrowser(ANDROID_FIREFOX_UA)).toBe("firefox");
    expect(detectBrowser(ANDROID_SAMSUNG_UA)).toBe("samsung");
  });

  it("names desktop browsers as other", () => {
    expect(detectBrowser(DESKTOP_UA)).toBe("other");
  });
});

describe("detectInstallContext", () => {
  it("combines platform, browser and whether it is an in-app browser", () => {
    expect(detectInstallContext({ userAgent: IOS_UA })).toEqual({
      platform: "ios",
      browser: "safari",
      inApp: false,
    });
    expect(detectInstallContext({ userAgent: ANDROID_SAMSUNG_UA })).toEqual({
      platform: "android",
      browser: "samsung",
      inApp: false,
    });
    expect(detectInstallContext({ userAgent: IOS_INSTAGRAM_UA })).toEqual({
      platform: "ios",
      browser: "other",
      inApp: true,
    });
    expect(detectInstallContext({ userAgent: ANDROID_WEBVIEW_UA })).toEqual({
      platform: "android",
      browser: "chrome",
      inApp: true,
    });
  });
});

describe("installGuidePresentation", () => {
  const base = {
    variant: "app" as const,
    platform: "android" as const,
    installed: false,
    dismissed: false,
    canPrompt: true,
    revealed: false,
  };

  it("stays hidden once the app is installed or on other platforms (desktop)", () => {
    for (const variant of ["app", "auth"] as const) {
      expect(installGuidePresentation({ ...base, variant, installed: true })).toBe("hidden");
      expect(
        installGuidePresentation({ ...base, variant, platform: "other", canPrompt: false }),
      ).toBe("hidden");
      expect(installGuidePresentation({ ...base, variant, platform: "ios" })).not.toBe("hidden");
    }
  });

  it("in the app: offers the native prompt on Android, steps on iOS, and the small button after dismissal", () => {
    expect(installGuidePresentation(base)).toBe("prompt");
    expect(installGuidePresentation({ ...base, canPrompt: false })).toBe("steps");
    expect(installGuidePresentation({ ...base, platform: "ios", canPrompt: false })).toBe("steps");
    expect(installGuidePresentation({ ...base, dismissed: true })).toBe("compact");
    expect(installGuidePresentation({ ...base, dismissed: true, revealed: true })).toBe("prompt");
    expect(
      installGuidePresentation({ ...base, platform: "ios", canPrompt: false, dismissed: true }),
    ).toBe("compact");
    expect(
      installGuidePresentation({ ...base, platform: "ios", canPrompt: false, dismissed: true, revealed: true }),
    ).toBe("steps");
  });

  it("in login/sign-up: Android with the prompt event shows the card; iOS and no-prompt show only the small button until she taps it", () => {
    expect(installGuidePresentation({ ...base, variant: "auth" })).toBe("prompt");
    expect(
      installGuidePresentation({ ...base, variant: "auth", platform: "ios", canPrompt: false }),
    ).toBe("compact");
    expect(installGuidePresentation({ ...base, variant: "auth", canPrompt: false })).toBe("compact");
    expect(
      installGuidePresentation({ ...base, variant: "auth", canPrompt: false, revealed: true }),
    ).toBe("steps");
    expect(
      installGuidePresentation({ ...base, variant: "auth", platform: "ios", canPrompt: false, revealed: true }),
    ).toBe("steps");
    expect(installGuidePresentation({ ...base, variant: "auth", dismissed: true })).toBe("compact");
    expect(
      installGuidePresentation({ ...base, variant: "auth", dismissed: true, revealed: true }),
    ).toBe("prompt");
  });
});

describe("installSteps", () => {
  it("walks iOS Safari through Compartir → Agregar a pantalla de inicio", () => {
    const steps = installSteps("ios");
    expect(steps.title).toContain("pantalla de inicio");
    expect(steps.steps.join(" ")).toContain("Compartir");
    expect(steps.steps.join(" ")).toContain("Agregar a pantalla de inicio");
    expect(steps.steps.length).toBeGreaterThan(1);
    expect(installSteps("ios", { browser: "safari" })).toEqual(steps);
  });

  it("walks Android through the browser install menu by default", () => {
    const steps = installSteps("android");
    expect(steps.title).toContain("Movimiento Sano");
    expect(steps.steps.join(" ")).toContain("Instalar");
    expect(steps.steps.length).toBeGreaterThan(1);
  });

  it("sends an in-app browser on iOS to Safari first", () => {
    const steps = installSteps("ios", { browser: "other", inApp: true });
    const text = steps.steps.join(" ");
    expect(text).toContain("Abrir en Safari");
    expect(text).toContain("Agregar a pantalla de inicio");
  });

  it("sends an in-app browser on Android to her browser, without hardcoding Chrome (some phones have no Chrome)", () => {
    const steps = installSteps("android", { browser: "chrome", inApp: true });
    const text = steps.steps.join(" ");
    expect(text).toContain("Abrir en el navegador");
    expect(text).toContain("Chrome o el que tengas");
    expect(text).not.toContain("Compartir");
  });

  it("sends Chrome and Firefox on iOS to Safari: only Safari installs the standalone app", () => {
    for (const browser of ["chrome", "firefox"] as const) {
      const steps = installSteps("ios", { browser });
      expect(steps.steps.join(" ")).toContain("Abrir en Safari");
    }
  });

  it("names the right menu on Android Chrome, Samsung Internet and Firefox", () => {
    expect(installSteps("android", { browser: "chrome" }).steps.join(" ")).toContain("Instalar aplicación");
    expect(installSteps("android", { browser: "samsung" }).steps.join(" ")).toContain("☰");
    expect(installSteps("android", { browser: "firefox" }).steps.join(" ")).toContain("Agregar a pantalla de inicio");
  });

  it("prefers the in-app instruction over the browser steps", () => {
    const steps = installSteps("ios", { browser: "safari", inApp: true });
    expect(steps.steps.join(" ")).toContain("Abrir en Safari");
  });

  it("sends Gmail on iOS (even with Safari in its user agent) to Safari first", () => {
    const ua =
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1 Gmail/6.0.231217";
    const context = detectInstallContext({ userAgent: ua });
    expect(context.inApp).toBe(true);
    const steps = installSteps(context.platform, { browser: context.browser, inApp: context.inApp });
    expect(steps.steps.join(" ")).toContain("Abrir en Safari");
  });
});

describe("install guide dismissal (localStorage)", () => {
  function fakeStorage(initial: Record<string, string> = {}) {
    const data = new Map(Object.entries(initial));
    return {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => void data.set(key, value),
    };
  }

  it("is not dismissed when the key is missing or holds another value", () => {
    expect(isInstallGuideDismissed(fakeStorage())).toBe(false);
    expect(isInstallGuideDismissed(fakeStorage({ "ms.install-guide-dismissed": "0" }))).toBe(false);
  });

  it("stays dismissed once the guide marked itself dismissed", () => {
    const storage = fakeStorage({ "ms.install-guide-dismissed": "1" });
    expect(isInstallGuideDismissed(storage)).toBe(true);
    // Dismissing again keeps the same flag, nothing else is written.
    dismissInstallGuide(storage);
    expect(storage.getItem("ms.install-guide-dismissed")).toBe("1");
  });

  it("marks the guide dismissed for her next visits", () => {
    const storage = fakeStorage();
    dismissInstallGuide(storage);
    expect(isInstallGuideDismissed(storage)).toBe(true);
  });
});
