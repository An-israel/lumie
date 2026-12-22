// A stand-in for Resend's send-email API, used only by CI's end-to-end tests.
// Stores what would have been sent so tests can read it back.
//   RESEND_API_KEY  key the app uses (re_…)    PORT  default 4020
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";

const KEY = process.env.RESEND_API_KEY;
const PORT = Number(process.env.PORT ?? 4020);
if (!KEY?.startsWith("re_")) throw new Error("RESEND_API_KEY (re_) is required");

let emails = [];
const byIdempotencyKey = new Map();
let outage = false;

const json = (res, status, body) => {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
};
const readBody = (req) => new Promise((resolve) => { let d = ""; req.on("data", (c) => (d += c)); req.on("end", () => resolve(d)); });

createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  if (url.pathname === "/__emails") {
    const to = url.searchParams.get("to");
    return json(res, 200, emails.filter((e) => !to || e.to.includes(to.toLowerCase())));
  }
  if (url.pathname === "/__control/outage") { outage = url.searchParams.get("on") === "1"; return json(res, 200, { outage }); }

  if (req.method === "POST" && url.pathname === "/emails") {
    if (req.headers.authorization !== `Bearer ${KEY}`) return json(res, 401, { name: "validation_error", message: "API key is invalid" });
    if (outage) return json(res, 503, { name: "internal_server_error", message: "Service unavailable" });
    const body = JSON.parse((await readBody(req)) || "{}");
    if (!body.from || !Array.isArray(body.to) || !body.subject || !body.html) return json(res, 422, { name: "validation_error", message: "Missing fields" });
    const key = req.headers["idempotency-key"];
    if (key && byIdempotencyKey.has(key)) return json(res, 200, { id: byIdempotencyKey.get(key) });
    const id = randomUUID();
    if (key) byIdempotencyKey.set(key, id);
    emails.push({ id, from: body.from, to: body.to.map((t) => t.toLowerCase()), reply_to: body.reply_to, subject: body.subject, html: body.html, text: body.text, tags: body.tags, idempotencyKey: key });
    console.log(`[mock-resend] ${body.subject} -> ${body.to.join(",")}`);
    return json(res, 200, { id });
  }
  json(res, 404, { message: "Not found" });
}).listen(PORT, "127.0.0.1", () => console.log(`[mock-resend] listening on ${PORT}`));
