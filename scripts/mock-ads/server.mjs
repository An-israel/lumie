// A stand-in for Meta's Conversions API and TikTok's Events API, used only
// by CI's end-to-end tests. Stores what would have been sent.
//   META_CAPI_ACCESS_TOKEN, TIKTOK_EVENTS_ACCESS_TOKEN   PORT  default 4030
import { createServer } from "node:http";

const META = process.env.META_CAPI_ACCESS_TOKEN;
const TIKTOK = process.env.TIKTOK_EVENTS_ACCESS_TOKEN;
const PORT = Number(process.env.PORT ?? 4030);
if (!META || !TIKTOK) throw new Error("META_CAPI_ACCESS_TOKEN and TIKTOK_EVENTS_ACCESS_TOKEN are required");

const events = [];
const json = (res, status, body) => {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
};
const readBody = (req) => new Promise((resolve) => { let d = ""; req.on("data", (c) => (d += c)); req.on("end", () => resolve(d)); });

createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  if (url.pathname === "/__events") return json(res, 200, events);

  const meta = url.pathname.match(/^\/v\d+\.\d+\/(\d+)\/events$/);
  if (req.method === "POST" && meta) {
    const raw = await readBody(req);
    const body = JSON.parse(raw || "{}");
    if (body.access_token !== META) return json(res, 401, { error: { message: "Invalid OAuth access token", code: 190 } });
    if (!Array.isArray(body.data) || !body.data[0]?.event_name) return json(res, 400, { error: { message: "Invalid parameter", code: 100 } });
    delete body.access_token;
    events.push({ platform: "meta", pixel: meta[1], body, raw: raw.replace(META, "[token]") });
    console.log(`[mock-ads] meta ${body.data[0].event_name} ${body.data[0].event_id}`);
    return json(res, 200, { events_received: body.data.length, fbtrace_id: "ci" });
  }
  if (req.method === "POST" && url.pathname === "/open_api/v1.3/event/track/") {
    const raw = await readBody(req);
    if (req.headers["access-token"] !== TIKTOK) return json(res, 200, { code: 40105, message: "Access token is incorrect" });
    const body = JSON.parse(raw || "{}");
    if (!body.event_source_id || !Array.isArray(body.data)) return json(res, 200, { code: 40002, message: "Invalid parameter" });
    events.push({ platform: "tiktok", pixel: body.event_source_id, body, raw });
    console.log(`[mock-ads] tiktok ${body.data[0]?.event} ${body.data[0]?.event_id}`);
    return json(res, 200, { code: 0, message: "OK" });
  }
  json(res, 404, { message: "Not found" });
}).listen(PORT, "127.0.0.1", () => console.log(`[mock-ads] listening on ${PORT}`));
