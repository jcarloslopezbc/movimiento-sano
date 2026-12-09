// Lets the seed scripts import the CMS modules, which import each other without the ".ts" extension
// (the bundler resolves them): a resolve hook adds it. Register it before importing those modules.

import * as nodeModule from "node:module";

type Resolve = (specifier: string, context: unknown) => unknown;
type RegisterHooks = (hooks: { resolve(specifier: string, context: unknown, nextResolve: Resolve): unknown }) => void;

// `registerHooks` needs Node 22.15+ and is newer than the installed @types/node: on an older Node it
// returns false, and the caller skips (or refuses) what needs those modules.
export function registerTsResolve(): boolean {
  const { registerHooks } = nodeModule as unknown as { registerHooks?: RegisterHooks };
  if (typeof registerHooks !== "function") return false;
  registerHooks({
    resolve(specifier, context, nextResolve) {
      try {
        return nextResolve(specifier, context);
      } catch (error) {
        const missingFile = (error as { code?: string }).code === "ERR_MODULE_NOT_FOUND";
        if (missingFile && specifier.startsWith(".") && !/\.\w+$/.test(specifier)) return nextResolve(`${specifier}.ts`, context);
        throw error;
      }
    },
  });
  return true;
}
