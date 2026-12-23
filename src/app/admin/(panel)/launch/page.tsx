import type { Metadata } from "next";
import { Card, OwnerOnly, PageTitle } from "@/components/admin/ui";
import { requireOwnerPage } from "@/lib/admin/session";
import { launchEnvChecks, type LaunchItem } from "@/lib/ops/launch";
import { supabaseServer } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Launch checklist" };

export default async function LaunchPage() {
  if (!(await requireOwnerPage())) return <OwnerOnly />;
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("launch_readiness");
  if (error || !data) return <Card><p>Couldn&apos;t load the checklist. Reload the page.</p></Card>;
  const items = [...(data as LaunchItem[]), ...launchEnvChecks()];
  const left = items.filter((item) => !item.ok).length;
  return (
    <div className="space-y-4">
      <PageTitle>Launch checklist</PageTitle>
      <p role="status" data-testid="launch-summary" className={`rounded-xl p-3 font-bold ${left ? "bg-glow" : "bg-white"}`}>
        {left ? `${left} item${left === 1 ? "" : "s"} left before launch.` : "Everything here is ready. Finish the steps in docs/LAUNCH.md."}
      </p>
      <Card>
        <ul className="divide-y divide-mist" data-testid="launch-items">
          {items.map((item) => (
            <li key={item.key} className="flex gap-3 py-3" data-ok={item.ok}>
              <span aria-hidden className={`mt-0.5 h-5 w-5 shrink-0 rounded-full ${item.ok ? "bg-night" : "bg-glow ring-2 ring-night"}`} />
              <div>
                <p className="font-semibold">{item.label} <span className="sr-only">{item.ok ? "(ready)" : "(not ready)"}</span></p>
                <p className="text-sm text-muted">{item.detail}</p>
              </div>
            </li>
          ))}
        </ul>
      </Card>
      <Card title="Not checked here">
        <p className="text-sm">The domain, the Resend domain, the sitemap in Google Search Console and the real test order are done
          by hand. They are listed in docs/LAUNCH.md, together with <code>scripts/launch/check.mjs</code>, which checks every public page for placeholders.</p>
      </Card>
    </div>
  );
}
