import type { NextRequest } from "next/server";

// Absolute URL for an internal path such as "/login?next=%2Fapp".
// Uses request.nextUrl (public host), not request.url (the address the server listens on).
export function internalUrl(request: NextRequest, pathWithQuery: string): URL {
  const url = request.nextUrl.clone();
  const queryStart = pathWithQuery.indexOf("?");
  url.pathname = queryStart === -1 ? pathWithQuery : pathWithQuery.slice(0, queryStart);
  url.search = queryStart === -1 ? "" : pathWithQuery.slice(queryStart);
  return url;
}
