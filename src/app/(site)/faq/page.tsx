import type { Metadata } from "next";
import { PreorderNotice } from "@/components/site/preorder-notice";
import { JsonLd } from "@/components/site/json-ld";
import { Prose } from "@/components/site/prose";
import { WhatsAppButton } from "@/components/site/whatsapp-button";
import { fillFeeTokens, renderMarkdown } from "@/lib/content";
import { getDeliveryOptions, getFaqs, getPublicSettings } from "@/lib/data/catalog";

export const metadata: Metadata = {
  title: "Rechargeable fan questions: runtime, delivery, pay on delivery",
  description:
    "How long a rechargeable fan lasts, delivery fees across Lagos, pay on delivery, charging and returns. Answers from Lumie.",
  alternates: { canonical: "/faq" },
};

export default async function FaqPage() {
  const [faqs, options, settings] = await Promise.all([getFaqs(), getDeliveryOptions(), getPublicSettings()]);

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <h1 className="text-3xl font-extrabold">Questions</h1>
      <p className="mt-2 text-muted">Can&apos;t find your answer? Chat with us on WhatsApp.</p>
      <PreorderNotice className="mt-6" />
      <div className="mt-8 divide-y divide-mist rounded-2xl border border-mist">
        {faqs.map((faq) => (
          <details key={faq.id} className="px-5 py-4" id={`q-${faq.id}`}>
            <summary className="min-h-tap cursor-pointer list-none text-lg font-semibold">{faq.question}</summary>
            <Prose className="mt-3" html={renderMarkdown(faq.answer, options)} />
          </details>
        ))}
      </div>

      <WhatsAppButton number={settings.whatsappNumber} message="Hi Lumie, I have a question." />
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: faqs.map((faq) => ({
            "@type": "Question",
            name: faq.question,
            acceptedAnswer: { "@type": "Answer", text: fillFeeTokens(faq.answer, options) },
          })),
        }}
      />
    </div>
  );
}
