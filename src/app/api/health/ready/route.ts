import { connection } from "next/server";
import { dependencyChecks } from "@/lib/health/checks";

// Readiness: the app can serve traffic (database and storage reachable).
export async function GET() {
  await connection();
  try {
    const checks = await dependencyChecks();
    const ok = Object.values(checks).every((check) => check.ok);
    return Response.json({ status: ok ? "ready" : "not_ready", checks }, { status: ok ? 200 : 503 });
  } catch {
    return Response.json({ status: "not_ready" }, { status: 503 });
  }
}
