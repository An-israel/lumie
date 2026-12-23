// Latency and throughput measurement (items 91-94), no dependencies.
//   node scripts/load/measure.mjs <base-url> [seconds=20] [concurrency=10]
// Requests each path repeatedly with N parallel clients and prints requests
// per second and p50/p95/p99/max latency. Run it against a preview or
// production deployment for real numbers (not against a laptop dev server).
const base = (process.argv[2] ?? "http://127.0.0.1:3000").replace(/\/$/, "");
const seconds = Number(process.argv[3] ?? 20);
const concurrency = Number(process.argv[4] ?? 10);
const paths = ["/", "/fan/rechargeable-table-fan", "/faq", "/delivery", "/api/health/live", "/api/health"];

const pct = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];

async function measure(path) {
  const times = [];
  let errors = 0;
  const end = Date.now() + seconds * 1000;
  async function client() {
    while (Date.now() < end) {
      const started = performance.now();
      try {
        const res = await fetch(base + path, { headers: { "user-agent": "lumie-measure" } });
        await res.arrayBuffer();
        if (!res.ok) errors++;
      } catch {
        errors++;
      }
      times.push(performance.now() - started);
    }
  }
  await Promise.all(Array.from({ length: concurrency }, client));
  times.sort((a, b) => a - b);
  return {
    path,
    requests: times.length,
    rps: (times.length / seconds).toFixed(1),
    p50: pct(times, 50).toFixed(1),
    p95: pct(times, 95).toFixed(1),
    p99: pct(times, 99).toFixed(1),
    max: times[times.length - 1].toFixed(1),
    errors,
  };
}

console.log(`Base ${base}, ${seconds}s per path, ${concurrency} parallel clients\n`);
console.log("| Path | Requests | Req/s | p50 ms | p95 ms | p99 ms | max ms | Errors |");
console.log("|---|---|---|---|---|---|---|---|");
for (const path of paths) {
  const r = await measure(path);
  console.log(`| ${r.path} | ${r.requests} | ${r.rps} | ${r.p50} | ${r.p95} | ${r.p99} | ${r.max} | ${r.errors} |`);
}
