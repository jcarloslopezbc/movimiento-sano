import { describe, expect, it } from "vitest";

import {
  detectPlatform,
  detectStandalone,
  installGuideMode,
  installSteps,
  isInstallGuideDismissed,
  dismissInstallGuide,
} from "./install";

const IOS_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
const IPAD_UA =
  "Mozilla/5.0 (iPad; CPU OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1";
const ANDROID_UA =
  "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";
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

describe("installGuideMode", () => {
  it("stays hidden once the app is installed", () => {
    expect(
      installGuideMode({ platform: "android", installed: true, dismissed: false, canPrompt: true }),
    ).toBe("hidden");
    expect(
      installGuideMode({ platform: "ios", installed: true, dismissed: false, canPrompt: false }),
    ).toBe("hidden");
  });

  it("stays hidden after she dismisses the guide", () => {
    expect(
      installGuideMode({ platform: "ios", installed: false, dismissed: true, canPrompt: false }),
    ).toBe("hidden");
    expect(
      installGuideMode({ platform: "android", installed: false, dismissed: true, canPrompt: true }),
    ).toBe("hidden");
  });

  it("stays hidden on other platforms (desktop), where the guide has no steps", () => {
    expect(
      installGuideMode({ platform: "other", installed: false, dismissed: false, canPrompt: false }),
    ).toBe("hidden");
  });

  it("offers the native install prompt on Android when the browser event was captured", () => {
    expect(
      installGuideMode({ platform: "android", installed: false, dismissed: false, canPrompt: true }),
    ).toBe("prompt");
  });

  it("shows manual steps when there is no prompt event (Android) and always on iOS", () => {
    expect(
      installGuideMode({ platform: "android", installed: false, dismissed: false, canPrompt: false }),
    ).toBe("steps");
    expect(
      installGuideMode({ platform: "ios", installed: false, dismissed: false, canPrompt: false }),
    ).toBe("steps");
  });
});

describe("installSteps", () => {
  it("walks iOS through Compartir → Agregar a pantalla de inicio", () => {
    const steps = installSteps("ios");
    expect(steps.title).toContain("pantalla de inicio");
    expect(steps.steps.join(" ")).toContain("Compartir");
    expect(steps.steps.join(" ")).toContain("Agregar a pantalla de inicio");
    expect(steps.steps.length).toBeGreaterThan(1);
  });

  it("walks Android through the browser install menu", () => {
    const steps = installSteps("android");
    expect(steps.title).toContain("Movimiento Sano");
    expect(steps.steps.join(" ")).toContain("Instalar");
    expect(steps.steps.length).toBeGreaterThan(1);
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
