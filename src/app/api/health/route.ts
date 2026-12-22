import { connection } from "next/server";
import { dependencyChecks } from "@/lib/health/checks";

// Full health check for uptime monitors: 200 when every dependency answers,
// 503 with details otherwise.
export async function GET() {
  await connection();
  let checks;
  try {
    checks = await dependencyChecks();
  } catch (error) {
    return Response.json(
      { status: "error", error: error instanceof Error ? error.message : "unknown error" },
      { status: 503 },
    );
  }
  const ok = Object.values(checks).every((check) => check.ok);
  return Response.json(
    { status: ok ? "ok" : "degraded", checks, time: new Date().toISOString() },
    { status: ok ? 200 : 503 },
  );
}
