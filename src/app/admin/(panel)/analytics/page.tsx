import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { Card, PageTitle } from "@/components/admin/ui";
import { requireStaff } from "@/lib/admin/session";
import { formatNaira } from "@/lib/money";
import { supabaseServer } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Analytics" };

type Analytics = {
  days: number;
  totals: { visitors: number; paid_orders: number; revenue_kobo: number; unpaid_orders: number; unpaid_kobo: number; refunded_orders: number };
  previous: { visitors: number; paid_orders: number; revenue_kobo: number };
  daily: { day: string; visitors: number; orders: number; revenue_kobo: number }[];
  funnel: Partial<Record<"home" | "page" | "product" | "cart" | "checkout" | "order", number>>;
  sources: { source: string; visitors: number; orders: number }[];
  campaigns: { campaign: string; source: string; visitors: number; orders: number }[];
  devices: { device: string; visitors: number; orders: number }[];
  products_viewed: { slug: string; name: string; visitors: number }[];
  products_sold: { name: string; quantity: number; revenue_kobo: number }[];
  areas: { area: string; orders: number; revenue_kobo: number }[];
};

const RANGES = [7, 30, 90] as const;
const SOURCE_LABEL: Record<string, string> = {
  tiktok: "TikTok", instagram: "Instagram", facebook: "Facebook", whatsapp: "WhatsApp", google: "Google",
  x: "X (Twitter)", youtube: "YouTube", email: "Email", other: "Other websites", direct: "Direct / unknown",
};
const DEVICE_LABEL: Record<string, string> = { mobile: "Phone", tablet: "Tablet", desktop: "Computer", unknown: "Unknown" };
const FUNNEL = [
  { step: "product", label: "Viewed a product" },
  { step: "cart", label: "Added to cart" },
  { step: "checkout", label: "Started checkout" },
  { step: "order", label: "Reached the thank-you page" },
] as const;

const n = (v: number) => v.toLocaleString("en-NG");
const pct = (part: number, whole: number) => (whole > 0 ? `${((part / whole) * 100).toFixed(1)}%` : "–");
const dayLabel = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-NG", { day: "numeric", month: "short", timeZone: "UTC" });

function change(now: number, before: number): ReactNode {
  if (before === 0) return now > 0 ? <span className="text-sm text-muted">new this period</span> : null;
  const diff = ((now - before) / before) * 100;
  const up = diff >= 0;
  return (
    <span className={`text-sm font-semibold ${up ? "text-[#0a7a3e]" : "text-[#b42318]"}`}>
      {up ? "▲" : "▼"} {Math.abs(diff).toFixed(0)}% <span className="font-normal text-muted">vs before</span>
    </span>
  );
}

function Tile({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="rounded-2xl bg-white p-4 shadow-sm">
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-1 text-2xl font-extrabold">{value}</p>
      {sub && <p className="mt-1">{sub}</p>}
    </div>
  );
}

/** One-series daily bar chart (single hue, values in each bar's tooltip). */
function DailyBars({ data, value, format, label }: {
  data: Analytics["daily"]; value: (d: Analytics["daily"][number]) => number; format: (v: number) => string; label: string;
}) {
  const W = 720, H = 180, top = 16, bottom = 22;
  const max = Math.max(1, ...data.map(value));
  const slot = W / Math.max(1, data.length);
  const bar = Math.max(2, slot - 2);
  const every = Math.ceil(data.length / 8);
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={label}>
        <line x1={0} x2={W} y1={top} y2={top} stroke="#e3e8ef" strokeDasharray="4 4" />
        <text x={W} y={top - 4} textAnchor="end" fontSize={11} fill="#5b6472">{format(max)}</text>
        <line x1={0} x2={W} y1={H - bottom} y2={H - bottom} stroke="#c9d1dc" />
        {data.map((d, i) => {
          const v = value(d);
          const h = ((H - top - bottom) * v) / max;
          const x = i * slot + (slot - bar) / 2;
          return (
            <g key={d.day}>
              <rect x={i * slot} y={top} width={slot} height={H - top - bottom} fill="transparent">
                <title>{`${dayLabel(d.day)}: ${format(v)}`}</title>
              </rect>
              {v > 0 && (
                <path
                  d={`M${x},${H - bottom} v${-Math.max(0, h - 4)} q0,-4 4,-4 h${Math.max(0, bar - 8)} q4,0 4,4 v${Math.max(0, h - 4)} z`}
                  fill="#0066ff" pointerEvents="none"
                />
              )}
              {i % every === 0 && (
                <text x={i * slot + slot / 2} y={H - 6} textAnchor="middle" fontSize={11} fill="#5b6472">{dayLabel(d.day)}</text>
              )}
            </g>
          );
        })}
      </svg>
    </figure>
  );
}

/** Table with an inline share bar in the first numeric column. */
function BarTable({ head, rows, share, empty }: { head: string[]; rows: ReactNode[][]; share: number[]; empty: string }) {
  if (rows.length === 0) return <p className="text-muted">{empty}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="text-muted">{head.map((h, i) => <th key={h} className={`py-2 pr-3 font-semibold ${i > 0 ? "text-right" : ""}`}>{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-mist">
              <td className="py-2 pr-3">
                <div className="font-semibold">{r[0]}</div>
                <div className="mt-1 h-1.5 rounded-full bg-mist">
                  <div className="h-1.5 rounded-full bg-[#0066ff]" style={{ width: `${Math.max(2, Math.min(100, share[i] * 100))}%` }} />
                </div>
              </td>
              {r.slice(1).map((c, j) => <td key={j} className="py-2 pr-3 text-right tabular-nums">{c}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function AnalyticsPage({ searchParams }: PageProps<"/admin/analytics">) {
  await requireStaff();
  const q = await searchParams;
  const requested = Number(Array.isArray(q.days) ? q.days[0] : q.days);
  const days = (RANGES as readonly number[]).includes(requested) ? requested : 30;
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("admin_analytics", { p_days: days });
  if (error || !data) return <Card><p>Couldn&apos;t load analytics. Reload the page.</p></Card>;
  const a = data as Analytics;
  const t = a.totals;
  const visitors = t.visitors;
  const sourceMax = Math.max(1, ...a.sources.map((s) => s.visitors));
  const viewedMax = Math.max(1, ...a.products_viewed.map((p) => p.visitors));
  const soldMax = Math.max(1, ...a.products_sold.map((p) => p.revenue_kobo));
  const areaMax = Math.max(1, ...a.areas.map((p) => p.orders));
  const deviceTotal = Math.max(1, a.devices.reduce((s, d) => s + d.visitors, 0));
  const campaignMax = Math.max(1, ...a.campaigns.map((c) => c.visitors));

  return (
    <div className="space-y-5">
      <PageTitle
        actions={
          <div className="flex gap-2" role="group" aria-label="Date range">
            {RANGES.map((r) => (
              <Link key={r} href={`/admin/analytics?days=${r}`} aria-current={r === days ? "page" : undefined}
                className="min-h-tap rounded-full px-4 py-3 font-semibold no-underline aria-[current=page]:bg-night aria-[current=page]:text-white">
                {r} days
              </Link>
            ))}
          </div>
        }
      >
        Analytics
      </PageTitle>
      <p className="text-sm text-muted">
        Last {days} days, Lagos time, compared with the {days} days before. Visitors are counted once per browser tab visit; no
        personal data is stored. Where visitors came from is recorded from 30 December 2026 onwards.
      </p>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <Tile label="Visitors" value={n(visitors)} sub={change(visitors, a.previous.visitors)} />
        <Tile label="Paid orders" value={n(t.paid_orders)} sub={change(t.paid_orders, a.previous.paid_orders)} />
        <Tile label="Revenue (paid)" value={formatNaira(t.revenue_kobo)} sub={change(t.revenue_kobo, a.previous.revenue_kobo)} />
        <Tile label="Conversion rate" value={pct(t.paid_orders, visitors)} sub={<span className="text-sm text-muted">paid orders ÷ visitors</span>} />
        <Tile label="Average order" value={t.paid_orders ? formatNaira(Math.round(t.revenue_kobo / t.paid_orders)) : "–"} />
        <Tile label="Didn't pay" value={n(t.unpaid_orders)}
          sub={<Link href="/admin/unpaid" className="text-sm">{formatNaira(t.unpaid_kobo)} left at checkout →</Link>} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Visitors per day">
          <DailyBars data={a.daily} value={(d) => d.visitors} format={n} label={`Visitors per day, last ${days} days`} />
        </Card>
        <Card title="Revenue per day (paid orders)">
          <DailyBars data={a.daily} value={(d) => d.revenue_kobo} format={formatNaira} label={`Revenue per day, last ${days} days`} />
        </Card>
      </div>

      <Card title="Where people drop off">
        {visitors === 0 ? <p className="text-muted">No visits in this period yet.</p> : (
          <ol className="space-y-3">
            <li>
              <div className="flex justify-between text-sm"><span className="font-semibold">Visited the site</span><span className="tabular-nums">{n(visitors)} · 100%</span></div>
              <div className="mt-1 h-3 rounded-full bg-[#0066ff]" />
            </li>
            {FUNNEL.map((f, i) => {
              const v = a.funnel[f.step] ?? 0;
              const prev = i === 0 ? visitors : (a.funnel[FUNNEL[i - 1].step] ?? 0);
              return (
                <li key={f.step}>
                  <div className="flex flex-wrap justify-between gap-2 text-sm">
                    <span className="font-semibold">{f.label}</span>
                    <span className="tabular-nums">{n(v)} · {pct(v, visitors)} <span className="text-muted">({pct(v, prev)} of the step before)</span></span>
                  </div>
                  <div className="mt-1 h-3 rounded-full bg-mist">
                    <div className="h-3 rounded-full bg-[#0066ff]" style={{ width: `${Math.max(1, (v / visitors) * 100)}%` }} />
                  </div>
                </li>
              );
            })}
          </ol>
        )}
        <p className="mt-3 text-sm text-muted">The thank-you page shows after checkout, so it also counts people who didn&apos;t finish paying. Paid orders are in the tiles above.</p>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Where visitors come from">
          <BarTable
            head={["Source", "Visitors", "Orders", "Conversion"]}
            rows={a.sources.map((s) => [SOURCE_LABEL[s.source] ?? s.source, n(s.visitors), n(s.orders), pct(s.orders, s.visitors)])}
            share={a.sources.map((s) => s.visitors / sourceMax)}
            empty="No visits with a known source yet."
          />
          <p className="mt-3 text-sm text-muted">
            Tip: add <code>?utm_source=tiktok&amp;utm_campaign=light-off-ep1</code> to links in your bios and ads so each one is
            counted exactly. WhatsApp chats often hide where a click came from, so they show as Direct unless the link has utm_source=whatsapp.
          </p>
        </Card>
        <Card title="Campaigns (utm_campaign)">
          <BarTable
            head={["Campaign", "Visitors", "Orders", "Conversion"]}
            rows={a.campaigns.map((c) => [<>{c.campaign} <span className="font-normal text-muted">· {SOURCE_LABEL[c.source] ?? c.source}</span></>, n(c.visitors), n(c.orders), pct(c.orders, c.visitors)])}
            share={a.campaigns.map((c) => c.visitors / campaignMax)}
            empty="No campaign links used yet."
          />
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Most viewed products">
          <BarTable
            head={["Product", "Visitors"]}
            rows={a.products_viewed.map((p) => [<Link key={p.slug} href={`/fan/${p.slug}`}>{p.name}</Link>, n(p.visitors)])}
            share={a.products_viewed.map((p) => p.visitors / viewedMax)}
            empty="No product views yet."
          />
        </Card>
        <Card title="Best sellers (paid orders)">
          <BarTable
            head={["Product", "Units", "Revenue"]}
            rows={a.products_sold.map((p) => [p.name, n(p.quantity), formatNaira(p.revenue_kobo)])}
            share={a.products_sold.map((p) => p.revenue_kobo / soldMax)}
            empty="No paid orders yet."
          />
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Top delivery areas (paid orders)">
          <BarTable
            head={["Area", "Orders", "Revenue"]}
            rows={a.areas.map((r) => [r.area, n(r.orders), formatNaira(r.revenue_kobo)])}
            share={a.areas.map((r) => r.orders / areaMax)}
            empty="No paid orders yet."
          />
        </Card>
        <Card title="Devices">
          <BarTable
            head={["Device", "Visitors", "Share", "Orders"]}
            rows={a.devices.map((d) => [DEVICE_LABEL[d.device] ?? d.device, n(d.visitors), pct(d.visitors, deviceTotal), n(d.orders)])}
            share={a.devices.map((d) => d.visitors / deviceTotal)}
            empty="No visits yet."
          />
        </Card>
      </div>
      {t.refunded_orders > 0 && <p className="text-sm text-muted">{n(t.refunded_orders)} refunded order(s) in this period are left out of revenue.</p>}
    </div>
  );
}

