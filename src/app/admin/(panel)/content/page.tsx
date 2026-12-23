import type { Metadata } from "next";
import { ActionForm } from "@/components/admin/action-form";
import { ImageManager } from "@/components/admin/image-manager";
import { MediaField } from "@/components/admin/media-field";
import { Card, dangerButton, Field, inputClass, OwnerOnly, PageTitle, smallButton } from "@/components/admin/ui";
import { requireOwnerPage } from "@/lib/admin/session";
import { readSettings, settingText } from "@/lib/admin/settings";
import { supabaseServer } from "@/lib/supabase/server";
import { deleteFaq, saveFaq, saveHome, saveLaunch, savePage } from "./actions";

export const metadata: Metadata = { title: "Content" };

function FaqFields({ faq }: { faq?: { id: string; question: string; answer: string; sort_order: number; is_published: boolean; show_on_product: boolean; version: number } }) {
  const scope = faq?.id ?? "new";
  return (
    <>
      <input type="hidden" name="id" value={faq?.id ?? ""} />
      <input type="hidden" name="version" value={faq?.version ?? ""} />
      <Field scope={scope} label="Question" name="question" defaultValue={faq?.question} required />
      <div>
        <label htmlFor={`answer-${scope}`} className="font-semibold">Answer</label>
        <textarea id={`answer-${scope}`} name="answer" defaultValue={faq?.answer} rows={6} required className={`${inputClass} py-2`} />
        <p className="text-sm text-muted">Markdown. {"{{fee:Ikeja}}"} shows the live delivery fee for that area.</p>
      </div>
      <div className="flex flex-wrap items-end gap-6">
        <Field scope={scope} label="Order" name="sort_order" type="number" defaultValue={faq?.sort_order ?? 100} className={`${inputClass} w-24`} />
        <label className="flex min-h-tap items-center gap-2"><input type="checkbox" name="is_published" defaultChecked={faq?.is_published ?? true} /> Published</label>
        <label className="flex min-h-tap items-center gap-2"><input type="checkbox" name="show_on_product" defaultChecked={faq?.show_on_product ?? false} /> Also on fan page</label>
      </div>
    </>
  );
}

export default async function ContentPage() {
  if (!(await requireOwnerPage())) return <OwnerOnly />;
  const supabase = await supabaseServer();
  const [settings, { data: pages }, { data: faqs }] = await Promise.all([
    readSettings(["announcement", "home_delivery_line", "hero_video_mp4", "hero_video_webm", "hero_poster", "hero_headline", "hero_headline_accent", "hero_subline", "hero_slides", "launch_at"]),
    supabase.from("pages").select("*").order("slug"),
    supabase.from("faqs").select("*").order("sort_order"),
  ]);
  return (
    <div className="space-y-4">
      <PageTitle>Content</PageTitle>

      <Card title="Launch date and pre-orders">
        <ActionForm
          action={saveLaunch}
          submitLabel="Save launch date"
          confirm="Change the launch date? On that date (midnight, Lagos time) each product's launch price becomes its price and pay on delivery comes back."
        >
          <Field
            label="Launch date"
            name="launch_date"
            type="date"
            defaultValue={typeof settings.launch_at === "string" ? settings.launch_at.slice(0, 10) : ""}
            hint="Until this date every order is a pre-order: paid online, delivered from this date. Blank = no pre-order (prices stay as they are)."
          />
        </ActionForm>
      </Card>

      <Card title="Home page">
        <ActionForm action={saveHome} submitLabel="Save home page">
          <Field label="Announcement line" name="announcement" defaultValue={settingText(settings.announcement)} maxLength={160} hint="Shown above the header on every page. Blank = hidden. Only true, current offers." />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Headline (white)" name="hero_headline" defaultValue={settingText(settings.hero_headline)} maxLength={40} />
            <Field label="Headline (yellow)" name="hero_headline_accent" defaultValue={settingText(settings.hero_headline_accent)} maxLength={40} />
          </div>
          <Field label="Sentence under the headline" name="hero_subline" defaultValue={settingText(settings.hero_subline)} maxLength={220} />
          <ImageManager
            name="hero_slides"
            folder="home"
            legend="Slideshow photos"
            max={6}
            emptyText="No slideshow photos yet. The home page shows the blackout video, else the product photos, else the logo."
            initial={Array.isArray(settings.hero_slides) ? (settings.hero_slides as unknown[]).filter((u): u is string => typeof u === "string") : []}
            hint="Up to 6 photos; they fade from one to the next. Wide photos (about 16:9, 1600 px wide) with the fan near the middle look best. Save the home page after adding."
          />
          <Field label="Delivery line" name="home_delivery_line" defaultValue={settingText(settings.home_delivery_line)} maxLength={160} hint="Under the main heading. Only promise what is true for every Lagos area." />
          <div className="grid gap-4 sm:grid-cols-3">
            <MediaField name="hero_video_mp4" label="Blackout video (MP4)" initial={settingText(settings.hero_video_mp4)} accept={["video/mp4"]} maxMb={4} hint="H.264, 720p or lower, under 1.5 MB is best." />
            <MediaField name="hero_video_webm" label="Blackout video (WebM)" initial={settingText(settings.hero_video_webm)} accept={["video/webm"]} maxMb={4} />
            <MediaField name="hero_poster" label="Video poster image" initial={settingText(settings.hero_poster)} accept={["image/webp", "image/avif", "image/jpeg", "image/png"]} maxMb={2} hint="Shown before the video plays." />
          </div>
        </ActionForm>
      </Card>

      <Card title="Policy pages">
        <div className="space-y-2">
          {(pages ?? []).map((p) => (
            <details key={p.slug} className="rounded-lg border border-mist p-3">
              <summary className="min-h-tap cursor-pointer content-center font-semibold">
                {p.title} <span className="text-sm text-muted">/{p.slug}{p.is_draft ? " · draft" : ""}{p.is_published ? "" : " · hidden"}</span>
              </summary>
              <ActionForm action={savePage} submitLabel="Save page" className="mt-3 space-y-3">
                <input type="hidden" name="slug" value={p.slug} />
                <input type="hidden" name="version" value={p.version} />
                <Field scope={p.slug} label="Title" name="title" defaultValue={p.title} required />
                <div>
                  <label htmlFor={`body-${p.slug}`} className="font-semibold">Text (Markdown)</label>
                  <textarea id={`body-${p.slug}`} name="body" defaultValue={p.body} rows={14} className={`${inputClass} py-2 font-mono text-sm`} />
                </div>
                <div className="flex flex-wrap gap-6">
                  <label className="flex min-h-tap items-center gap-2"><input type="checkbox" name="is_draft" defaultChecked={p.is_draft} /> Draft (shows “DRAFT: owner to approve”)</label>
                  <label className="flex min-h-tap items-center gap-2"><input type="checkbox" name="is_published" defaultChecked={p.is_published} /> Published</label>
                </div>
              </ActionForm>
            </details>
          ))}
        </div>
      </Card>

      <Card title="FAQ">
        <div className="space-y-2">
          {(faqs ?? []).map((f) => (
            <details key={f.id} className="rounded-lg border border-mist p-3">
              <summary className="min-h-tap cursor-pointer content-center font-semibold">{f.question}{f.is_published ? "" : " (hidden)"}</summary>
              <ActionForm action={saveFaq} submitLabel="Save question" className="mt-3 space-y-3">
                <FaqFields faq={f} />
              </ActionForm>
              <ActionForm action={deleteFaq} submitLabel="Delete question" submitClassName={`${dangerButton} mt-3`} confirm="Delete this question?">
                <input type="hidden" name="id" value={f.id} />
              </ActionForm>
            </details>
          ))}
        </div>
        <h3 className="mb-2 mt-5 font-bold">Add a question</h3>
        <ActionForm action={saveFaq} submitLabel="Add question" submitClassName={smallButton}>
          <FaqFields />
        </ActionForm>
      </Card>
    </div>
  );
}
