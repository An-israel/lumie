import type { Metadata } from "next";
import { ActionForm } from "@/components/admin/action-form";
import { Card, Field, inputClass, OwnerOnly, PageTitle, smallButton } from "@/components/admin/ui";
import { requireOwnerPage } from "@/lib/admin/session";
import { readSettings, settingText } from "@/lib/admin/settings";
import { formatNigerianPhone } from "@/lib/phone";
import { metaConfigured, tiktokConfigured } from "@/lib/pixels/server";
import { supabaseServer } from "@/lib/supabase/server";
import { saveBusiness, saveFlag, saveIntegrations, saveTracking } from "./actions";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  if (!(await requireOwnerPage())) return <OwnerOnly />;
  const supabase = await supabaseServer();
  const [s, { data: flags }, { data: schema }] = await Promise.all([
    readSettings(["business_name", "whatsapp_number", "business_email", "contact_hours", "email_sender", "owner_alert_email",
      "meta_pixel_id", "tiktok_pixel_id", "paystack_public_key", "payment_expiry_minutes",
      "meta_test_event_code", "tiktok_test_event_code", "cod_purchase_event"]),
    supabase.from("feature_flags").select("key, enabled, description").order("key"),
    supabase.rpc("admin_schema_version"),
  ]);
  const schemaInfo = (schema ?? {}) as { version?: string | null; count?: number };
  const whatsapp = settingText(s.whatsapp_number);
  return (
    <div className="space-y-4">
      <PageTitle>Settings</PageTitle>
      <Card title="Business details">
        <ActionForm action={saveBusiness} submitLabel="Save business details">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Business name" name="business_name" defaultValue={settingText(s.business_name)} required />
            <Field label="WhatsApp number" name="whatsapp_number" type="tel" defaultValue={whatsapp ? formatNigerianPhone(whatsapp) : ""} hint="Used for every WhatsApp button on the site" />
            <Field label="Business email" name="business_email" type="email" defaultValue={settingText(s.business_email)} hint="Shown on the contact page; replies to order emails go here" />
            <Field label="Contact hours" name="contact_hours" defaultValue={settingText(s.contact_hours)} hint="e.g. Mon–Sat, 8am–8pm" />
            <Field label="Email sender" name="email_sender" defaultValue={settingText(s.email_sender)} hint="Lumie <orders@your-domain> — the domain must be verified in Resend" />
            <Field label="Owner alert email" name="owner_alert_email" type="email" defaultValue={settingText(s.owner_alert_email)} hint="New orders, low stock, payment problems, messages" />
          </div>
        </ActionForm>
      </Card>

      <Card title="Payments">
        <ActionForm action={saveIntegrations} submitLabel="Save">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Paystack public key" name="paystack_public_key" defaultValue={settingText(s.paystack_public_key)} hint="pk_test_… or pk_live_…. The secret key lives only in the server settings." />
            <Field label="Time to pay online (minutes)" name="payment_expiry_minutes" type="number" min={10} max={180} defaultValue={settingText(s.payment_expiry_minutes)} hint="Unpaid Paystack orders release their stock after this" />
          </div>
          <p className="text-sm text-muted">Low-stock alert levels are set on each product.</p>
        </ActionForm>
      </Card>

      <Card title="Ads tracking (Meta and TikTok)">
        <ActionForm action={saveTracking} submitLabel="Save tracking settings">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Meta Pixel ID" name="meta_pixel_id" inputMode="numeric" defaultValue={settingText(s.meta_pixel_id)} />
            <Field label="TikTok Pixel ID" name="tiktok_pixel_id" defaultValue={settingText(s.tiktok_pixel_id)} />
            <div className="sm:col-span-2">
              <label htmlFor="f-cod_purchase_event" className="font-semibold">Pay on delivery counts as a purchase</label>
              <select id="f-cod_purchase_event" name="cod_purchase_event" defaultValue={settingText(s.cod_purchase_event)}
                aria-describedby="f-cod_purchase_event-hint" className={inputClass}>
                <option value="">Not chosen yet (no purchase sent for pay on delivery)</option>
                <option value="created">When the order is placed</option>
                <option value="delivered">When the order is delivered</option>
              </select>
              <p id="f-cod_purchase_event-hint" className="mt-1 text-sm text-muted">
                Online payments always count when Paystack confirms them. &ldquo;When delivered&rdquo; is reported by the server only.
              </p>
            </div>
            <Field label="Meta test event code" name="meta_test_event_code" defaultValue={settingText(s.meta_test_event_code)} hint="Only while checking in Events Manager; clear it afterwards" />
            <Field label="TikTok test event code" name="tiktok_test_event_code" defaultValue={settingText(s.tiktok_test_event_code)} hint="Only while checking in Events Manager; clear it afterwards" />
          </div>
          <p className="text-sm text-muted" data-testid="capi-status">
            Server-side events: Meta {metaConfigured() ? "access token set" : "no access token"} · TikTok {tiktokConfigured() ? "access token set" : "no access token"}.
            Pixels load only for visitors who accept ad cookies.
          </p>
        </ActionForm>
      </Card>

      <Card title="Switches">
        <ul className="divide-y divide-mist">
          {(flags ?? []).map((f) => (
            <li key={f.key} className="flex flex-wrap items-center justify-between gap-3 py-2">
              <span>
                <span className="font-semibold">{f.description ?? f.key}</span>
                <span className="block text-sm text-muted">{f.key} · {f.enabled ? "On" : "Off"}</span>
              </span>
              <ActionForm action={saveFlag} submitLabel={f.enabled ? "Switch off" : "Switch on"} submitClassName={smallButton}
                confirm={`${f.enabled ? "Switch off" : "Switch on"}: ${f.description ?? f.key}?`} className="flex flex-wrap items-center gap-2">
                <input type="hidden" name="key" value={f.key} />
                <input type="hidden" name="enabled" value={String(!f.enabled)} />
              </ActionForm>
            </li>
          ))}
        </ul>
      </Card>

      <Card title="Version">
        <p data-testid="schema-version">
          Database schema: <strong>{schemaInfo.version ?? "unknown"}</strong> ({schemaInfo.count ?? 0} migrations applied)
        </p>
        <p className="text-sm text-muted">
          App: {process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? "local build"}. Changes are listed in docs/CHANGELOG.md.
        </p>
      </Card>
    </div>
  );
}
