import { notFound } from "next/navigation";
import { JsonLd } from "./json-ld";
import { PreorderNotice } from "./preorder-notice";
import { Prose } from "./prose";
import { WhatsAppButton } from "./whatsapp-button";
import { renderMarkdown } from "@/lib/content";
import { getDeliveryOptions, getPage, getPublicSettings } from "@/lib/data/catalog";
import { publicEnv } from "@/lib/env.public";

export async function PolicyPage({ slug }: { slug: string }) {
  const [page, options, settings] = await Promise.all([getPage(slug), getDeliveryOptions(), getPublicSettings()]);
  if (!page) notFound();

  return (
    <article className="mx-auto max-w-3xl px-4 py-10">
      {/* Draft status is shown in the admin only, never to buyers. */}
      <h1 className="text-3xl font-extrabold">{page.title}</h1>
      {(slug === "delivery" || slug === "refunds" || slug === "returns") && <PreorderNotice className="mt-6" />}
      <Prose className="mt-6" html={renderMarkdown(page.body, options)} />
      <WhatsAppButton number={settings.whatsappNumber} message={`Hi Lumie, I have a question about your ${page.title.toLowerCase()} policy.`} />
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "Home", item: publicEnv.siteUrl },
            { "@type": "ListItem", position: 2, name: page.title, item: `${publicEnv.siteUrl}/${slug}` },
          ],
        }}
      />
    </article>
  );
}
