import type { Metadata } from "next";
import { Fact } from "@/components/site/fact";
import { WhatsAppButton, WhatsAppLink } from "@/components/site/whatsapp-button";
import { getPublicSettings } from "@/lib/data/catalog";
import { formatNigerianPhone } from "@/lib/phone";
import { ContactForm } from "./contact-form";

export const metadata: Metadata = {
  title: "Contact Lumie: WhatsApp, phone and email",
  description: "Chat with Lumie on WhatsApp, call or email. Questions about rechargeable fans, delivery and orders.",
  alternates: { canonical: "/contact" },
};

export default async function ContactPage() {
  const settings = await getPublicSettings();
  return (
    <div className="mx-auto grid max-w-5xl gap-10 px-4 py-10 sm:grid-cols-2">
      <div>
        <h1 className="text-3xl font-extrabold">Talk to us</h1>
        <p className="mt-2 text-muted">WhatsApp is the fastest way to reach us.</p>
        <WhatsAppLink
          number={settings.whatsappNumber}
          message="Hi Lumie, I have a question."
          className="mt-6 inline-flex min-h-tap w-full items-center justify-center rounded-full bg-[#25D366] px-6 font-bold text-night no-underline"
        >
          Chat on WhatsApp
        </WhatsAppLink>
        <dl className="mt-8 space-y-3">
          <div>
            <dt className="font-semibold">WhatsApp and phone</dt>
            <dd>
              {settings.whatsappNumber ? (
                <a href={`tel:${settings.whatsappNumber}`}>{formatNigerianPhone(settings.whatsappNumber)}</a>
              ) : (
                <Fact value={null} need="my business number" />
              )}
            </dd>
          </div>
          <div>
            <dt className="font-semibold">Email</dt>
            <dd>
              {settings.businessEmail ? (
                <a href={`mailto:${settings.businessEmail}`}>{settings.businessEmail}</a>
              ) : (
                <Fact value={null} need="TO CONFIRM: business email" />
              )}
            </dd>
          </div>
          <div>
            <dt className="font-semibold">Hours</dt>
            <dd><Fact value={settings.contactHours} need="TO CONFIRM: contact hours" /></dd>
          </div>
        </dl>
      </div>
      <div>
        <h2 className="text-xl font-bold">Send a message</h2>
        <p className="mt-1 text-sm text-muted">We reply by WhatsApp, phone or email.</p>
        <div className="mt-4">
          <ContactForm />
        </div>
      </div>
      <WhatsAppButton number={settings.whatsappNumber} message="Hi Lumie, I have a question." />
    </div>
  );
}
