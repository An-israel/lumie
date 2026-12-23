import { Suspense } from "react";
import { CartDrawer } from "@/components/cart/cart-drawer";
import { CartProvider } from "@/components/cart/cart-provider";
import { Pixels } from "@/components/pixels/pixels";
import { SiteFooter } from "@/components/site/footer";
import { SiteHeader } from "@/components/site/header";
import { JsonLd } from "@/components/site/json-ld";
import { getPublicSettings } from "@/lib/data/catalog";
import { launchDateLabel } from "@/lib/preorder";
import { publicEnv } from "@/lib/env.public";

export default async function SiteLayout({ children }: LayoutProps<"/">) {
  const settings = await getPublicSettings();
  return (
    <CartProvider>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:bg-white focus:p-2">
        Skip to content
      </a>
      <SiteHeader announcement={settings.announcement} launchLabel={launchDateLabel(settings.launchAt)} />
      <main id="main">{children}</main>
      <CartDrawer />
      {/* Reads the URL (route changes), so it streams in after the static shell. */}
      <Suspense fallback={null}>
        <Pixels metaPixelId={settings.metaPixelId} tiktokPixelId={settings.tiktokPixelId} />
      </Suspense>
      <SiteFooter
        whatsappNumber={settings.whatsappNumber}
        businessEmail={settings.businessEmail}
        contactHours={settings.contactHours}
      />
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "Organization",
          name: "Lumie",
          url: publicEnv.siteUrl,
          ...(settings.businessEmail ? { email: settings.businessEmail } : {}),
          ...(settings.whatsappNumber ? { telephone: settings.whatsappNumber } : {}),
          areaServed: "Lagos, Nigeria",
        }}
      />
    </CartProvider>
  );
}
