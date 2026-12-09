// Lets the seed scripts import the CMS modules, which import each other without the ".ts" extension
// and through the "@/" alias (the bundler resolves both): a resolve hook maps the alias and adds it. Register it before importing those modules.

import * as nodeModule from "node:module";

const SRC_URL = new URL("../../src/", import.meta.url);

type Resolve =(specifier: string, context: unknown) => unknown;
type RegisterHooks = (hooks: { resolve(specifier: string, context: unknown, nextResolve: Resolve): unknown }) => void;

// `registerHooks` needs Node 22.15+ and is newer than the installed @types/node: on an older Node it
// returns false, and the caller skips (or refuses) what needs those modules.
export function registerTsResolve(): boolean {
  const { registerHooks } = nodeModule as unknown as { registerHooks?: RegisterHooks };
  if (typeof registerHooks !== "function") return false;
  registerHooks({
    resolve(specifier, context, nextResolve) {
      // The "@/*" path alias of tsconfig points at src.
      const target = specifier.startsWith("@/") ? new URL(specifier.slice(2), SRC_URL).href : specifier;
      try {
        return nextResolve(target, context);
      } catch (error) {
        const missingFile = (error as { code?: string }).code === "ERR_MODULE_NOT_FOUND";
        const isPath = target.startsWith(".") || target.startsWith("file:");
        if (missingFile && isPath && !/\.\w+$/.test(target)) return nextResolve(`${target}.ts`, context);
        throw error;
      }
    },
  });
  return true;
}
