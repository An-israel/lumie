// A stand-in for Paystack's Transaction API, checkout page and webhooks,
// used only by CI's end-to-end tests. It follows Paystack's documented
// request and response shapes; real test keys are the final check.
//
//   PAYSTACK_SECRET_KEY  test secret the app uses (sk_test_…)
//   WEBHOOK_URL          where to send signed charge.success events
//   PORT                 default 4010
import { createHmac, randomBytes } from "node:crypto";
import { createServer } from "node:http";

const SECRET = process.env.PAYSTACK_SECRET_KEY;
const WEBHOOK_URL = process.env.WEBHOOK_URL;
const PORT = Number(process.env.PORT ?? 4010);
if (!SECRET?.startsWith("sk_test_") || !WEBHOOK_URL) throw new Error("PAYSTACK_SECRET_KEY (sk_test_) and WEBHOOK_URL are required");

const transactions = new Map(); // reference -> transaction
const byCode = new Map(); // access_code -> reference
let nextId = 5_000_000;
let outage = false;
let lastWebhook = null;

const json = (res, status, body) => {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
};
const readBody = (req) =>
  new Promise((resolve) => {
    let data = "";
    req.on("data", (chunk) => (data += chunk));
    req.on("end", () => resolve(data));
  });
const publicTx = (t) => ({
  id: t.id, domain: "test", status: t.status, reference: t.reference, amount: t.amount, currency: "NGN",
  channel: t.channel, paid_at: t.paid_at, created_at: t.created_at, customer: { email: t.email }, metadata: t.metadata,
});

async function sendWebhook(t) {
  const body = JSON.stringify({ event: "charge.success", data: publicTx(t) });
  const signature = createHmac("sha512", SECRET).update(body).digest("hex");
  lastWebhook = { body, signature };
  const response = await fetch(WEBHOOK_URL, { method: "POST", headers: { "content-type": "application/json", "x-paystack-signature": signature }, body });
  console.log(`[mock-paystack] webhook ${t.reference} -> ${response.status}`);
}

const page = (t, code) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Paystack test checkout (CI stand-in)</title></head><body style="font-family:sans-serif;padding:16px">
<h1>Paystack test checkout (CI stand-in)</h1><p>${t.email} pays ₦${(t.amount / 100).toLocaleString("en-NG")} for ${t.reference}</p>
${[["success", "Pay successfully"], ["failed", "Fail payment"], ["no-webhook", "Pay but lose the webhook"], ["wrong-amount", "Pay a different amount"]]
  .map(([o, l]) => `<form method="post" action="/checkout/${code}/${o}"><button style="margin:8px 0;padding:12px">${l}</button></form>`).join("")}
</body></html>`;

createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  const path = url.pathname;

  // Test controls
  if (path === "/__control/outage") { outage = url.searchParams.get("on") === "1"; return json(res, 200, { outage }); }
  if (path === "/__control/last-webhook") return json(res, 200, lastWebhook ?? {});

  // Hosted checkout page
  const checkout = path.match(/^\/checkout\/([a-z0-9]+)(?:\/([a-z-]+))?$/);
  if (checkout) {
    const reference = byCode.get(checkout[1]);
    const t = reference && transactions.get(reference);
    if (!t) { res.writeHead(404); return res.end("unknown checkout"); }
    if (req.method === "GET") { res.writeHead(200, { "content-type": "text/html" }); return res.end(page(t, checkout[1])); }
    const outcome = checkout[2];
    if (outcome === "failed") t.status = "failed";
    else {
      t.status = "success";
      t.channel = "card";
      t.paid_at = new Date().toISOString();
      if (outcome === "wrong-amount") t.amount -= 10_000;
      if (outcome !== "no-webhook") await sendWebhook(t);
    }
    const back = new URL(t.callback_url);
    back.searchParams.set("trxref", t.reference);
    back.searchParams.set("reference", t.reference);
    res.writeHead(302, { location: back.toString() });
    return res.end();
  }

  // API (Bearer secret key)
  if (req.headers.authorization !== `Bearer ${SECRET}`) return json(res, 401, { status: false, message: "Invalid key" });
  if (outage) return json(res, 503, { status: false, message: "Service unavailable" });

  if (req.method === "POST" && path === "/transaction/initialize") {
    const body = JSON.parse((await readBody(req)) || "{}");
    if (!body.email || !Number.isInteger(body.amount) || body.amount <= 0 || !body.reference) return json(res, 400, { status: false, message: "Invalid parameters" });
    if (transactions.has(body.reference)) return json(res, 400, { status: false, message: "Duplicate Transaction Reference" });
    const code = randomBytes(8).toString("hex");
    transactions.set(body.reference, {
      id: nextId++, status: "abandoned", reference: body.reference, amount: body.amount, email: body.email,
      channel: null, paid_at: null, created_at: new Date().toISOString(), metadata: body.metadata, callback_url: body.callback_url,
      channels: body.channels,
    });
    byCode.set(code, body.reference);
    return json(res, 200, { status: true, message: "Authorization URL created", data: { authorization_url: `http://127.0.0.1:${PORT}/checkout/${code}`, access_code: code, reference: body.reference } });
  }

  const verify = path.match(/^\/transaction\/verify\/(.+)$/);
  if (req.method === "GET" && verify) {
    const t = transactions.get(decodeURIComponent(verify[1]));
    if (!t) return json(res, 400, { status: false, message: "Transaction reference not found" });
    return json(res, 200, { status: true, message: "Verification successful", data: publicTx(t) });
  }

  if (req.method === "GET" && path === "/transaction") {
    const perPage = Number(url.searchParams.get("perPage") ?? 50);
    const pageNo = Number(url.searchParams.get("page") ?? 1);
    const all = [...transactions.values()].map(publicTx);
    return json(res, 200, { status: true, message: "Transactions retrieved", data: all.slice((pageNo - 1) * perPage, pageNo * perPage) });
  }

  json(res, 404, { status: false, message: "Not found" });
}).listen(PORT, "127.0.0.1", () => console.log(`[mock-paystack] listening on ${PORT}`));
