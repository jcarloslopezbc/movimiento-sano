import { connection } from "next/server";

// Liveness probe for Coolify and external uptime monitoring.
export async function GET() {
  await connection();
  return Response.json({ status: "ok", timestamp: new Date().toISOString() });
}
