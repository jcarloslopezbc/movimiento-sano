import { connection } from "next/server";

import { loadWeekSnapshot } from "@/features/workout-session/ui/today-data";

// GET /app/today-snapshot?modo=casa|maquinas -> her current week for the phone's offline copy of
// Today (odd/tasks/e20-offline-today.md S2). A Route Handler, not a Server Action: Next.js sends
// Server Actions one at a time per client, so this read would hold back saving her sets. Under
// /app, so the proxy requires her session and the service worker never caches it (S8).
export async function GET(request: Request): Promise<Response> {
  await connection();
  const modo = new URL(request.url).searchParams.get("modo");
  try {
    const week = await loadWeekSnapshot(modo);
    return Response.json({ week }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Could not read her week for the offline copy of Today", error);
    return Response.json({ error: "unavailable" }, { status: 503, headers: { "Cache-Control": "private, no-store" } });
  }
}
