import { connection } from "next/server";

import { checkHealth } from "@/shared/infrastructure/health";

// Health probe for Coolify, the Docker HEALTHCHECK and external uptime monitoring.
export async function GET() {
  await connection();
  const result = checkHealth();
  const timestamp = new Date().toISOString();

  if (!result.healthy) {
    return Response.json(
      { status: "error", reason: result.reason, timestamp },
      { status: 503 },
    );
  }

  return Response.json({ status: "ok", timestamp });
}
