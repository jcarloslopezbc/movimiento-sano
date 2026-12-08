import { safeNextPath } from "./credentials";

export const LOGIN_PATH = "/login";
export const SIGN_UP_PATH = "/registro";
// Areas that need a session. The admin area also needs a staff role, checked by its pages
// (src/features/profiles/ui/require-staff.ts), since the role lives in the database.
const PROTECTED_PREFIXES = ["/app", "/admin"];

function isProtected(pathname: string): boolean {
  return PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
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
  if (signedIn && (pathname === LOGIN_PATH || pathname === SIGN_UP_PATH)) {
    return safeNextPath(new URLSearchParams(search).get("next"));
  }
  return null;
}
