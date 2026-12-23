import Link from "next/link";
import { CookieSettingsButton } from "@/components/pixels/pixels";
import { Fact } from "./fact";
import { WhatsAppLink } from "./whatsapp-button";
import { formatNigerianPhone } from "@/lib/phone";
import { Logo } from "@/components/brand/logo";

const POLICIES = [
  { href: "/track", label: "Track my order" },
  { href: "/delivery", label: "Delivery" },
  { href: "/returns", label: "Returns" },
  { href: "/refunds", label: "Refunds" },
  { href: "/privacy", label: "Privacy" },
  { href: "/terms", label: "Terms" },
];

export function SiteFooter({
  whatsappNumber,
  businessEmail,
  contactHours,
}: {
  whatsappNumber: string | null;
  businessEmail: string | null;
  contactHours: string | null;
}) {
  return (
    <footer className="bg-night pb-24 text-white/85">
      <div className="mx-auto grid max-w-5xl gap-8 px-4 py-10 sm:grid-cols-3">
        <div>
          <p className="text-lg text-white"><Logo /></p>
          <p className="mt-2 text-sm">Rechargeable fans for Lagos power cuts. Cool air, even when the light goes.</p>
        </div>
        <div className="text-sm">
          <p className="font-semibold text-white">Talk to us</p>
          <ul className="mt-2 space-y-1">
            <li>
              WhatsApp:{" "}
              <WhatsAppLink number={whatsappNumber} message="Hi Lumie, I have a question." className="text-breeze">
                <Fact value={whatsappNumber && formatNigerianPhone(whatsappNumber)} need="my business number" />
              </WhatsAppLink>
            </li>
            <li>
              Email:{" "}
              {businessEmail ? (
                <a href={`mailto:${businessEmail}`} className="text-breeze">
                  {businessEmail}
                </a>
              ) : (
                <Fact value={null} need="TO CONFIRM: business email" />
              )}
            </li>
            <li>
              Hours: <Fact value={contactHours} need="TO CONFIRM: contact hours" />
            </li>
          </ul>
        </div>
        <nav aria-label="Policies" className="text-sm">
          <p className="font-semibold text-white">Policies</p>
          <ul className="mt-2 space-y-1">
            {POLICIES.map((item) => (
              <li key={item.href}>
                <Link href={item.href} className="text-breeze">
                  {item.label}
                </Link>
              </li>
            ))}
            <li>
              <CookieSettingsButton />
            </li>
          </ul>
        </nav>
      </div>
      <p className="px-4 text-center text-xs text-white/60">© Lumie. Prices in naira.</p>
    </footer>
  );
}
