import type { NextRequest } from "next/server";

import { updateSession } from "@/shared/infrastructure/supabase/session";

export async function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  matcher: [
    // Skip static assets, images, the health probe and the PWA files (service worker, manifests).
    "/((?!_next/static|_next/image|favicon.ico|api/health|sw\\.js(?:\\.map)?$|manifest\\.webmanifest$|admin\\.webmanifest$|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
