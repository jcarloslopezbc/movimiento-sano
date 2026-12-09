import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";

// Runs plain Node, as the seed scripts do: Vitest resolves the "@/" alias on its own and would hide a gap.
function importWithHook(modulePath: string): string {
  const script = [
    'const { registerTsResolve } = await import("./supabase/seed/ts-resolve.ts");',
    "registerTsResolve();",
    `await import(${JSON.stringify(modulePath)});`,
    'console.log("ok");',
  ].join("\n");
  return execFileSync(
    process.execPath,
    ["--conditions=react-server", "--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", "--input-type=module", "-e", script],
    { cwd: process.cwd(), encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  ).trim();
}

describe("registerTsResolve", () => {
  it("resolves the \"@/\" alias of tsconfig to src, adding the .ts extension", () => {
    expect(importWithHook("./src/features/welcome/infrastructure/supabase-welcome-repository.ts")).toBe("ok");
  });

  it("still adds the .ts extension to relative imports", () => {
    expect(importWithHook("./src/features/program/infrastructure/supabase-content-repository.ts")).toBe("ok");
  });
});
