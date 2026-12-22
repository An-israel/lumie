import { connection } from "next/server";

// Liveness: the app process is running. No dependency calls.
export async function GET() {
  await connection();
  return Response.json({ status: "ok" });
}
