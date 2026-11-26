import { safeNextPath } from "./credentials";

export const LOGIN_PATH = "/login";
const PROTECTED_PREFIX = "/app";

function isProtected(pathname: string): boolean {
  return pathname === PROTECTED_PREFIX || pathname.startsWith(`${PROTECTED_PREFIX}/`);
}

// Returns where to redirect, or null to let the request through.
export function guardRoute({
  pathname,
  search,
  signedIn,
}: {
  pathname: string;
  search: string;
  signedIn: boolean;
}): string | null {
  if (!signedIn && isProtected(pathname)) {
    return `${LOGIN_PATH}?next=${encodeURIComponent(pathname + search)}`;
  }
  if (signedIn && pathname === LOGIN_PATH) {
    return safeNextPath(new URLSearchParams(search).get("next"));
  }
  return null;
}
