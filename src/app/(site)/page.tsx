import type { Metadata } from "next";
import Link from "next/link";
import { Fact, Placeholder } from "@/components/site/fact";
import { FanIllustration } from "@/components/site/fan-illustration";
import { HeroMedia } from "@/components/site/hero-media";
import { OrderNowLink } from "@/components/site/order-now";
import { WhatsAppButton } from "@/components/site/whatsapp-button";
import { getDeliveryOptions, getMainProduct, getPublicSettings } from "@/lib/data/catalog";
import type { DeliveryOption } from "@/lib/data/types";
import { formatNaira } from "@/lib/money";

export const metadata: Metadata = {
  title: { absolute: "Rechargeable Fan in Lagos | Pay on Delivery | Lumie" },
  description:
    "Rechargeable LED table fan with a built-in light for power cuts. Delivery across Lagos, pay when it arrives.",
  alternates: { canonical: "/" },
};

function zoneSummary(options: DeliveryOption[]) {
  const zones: { name: string; areas: string[]; fee: number; cod: boolean }[] = [];
  for (const option of options) {
    const zone = zones.find((z) => z.name === option.zone_name);
    if (zone) zone.areas.push(option.area_name);
    else zones.push({ name: option.zone_name, areas: [option.area_name], fee: option.fee_kobo, cod: option.cod_allowed });
  }
  return zones;
}

export default async function HomePage() {
  const [product, settings, options] = await Promise.all([getMainProduct(), getPublicSettings(), getDeliveryOptions()]);
  const productHref = product ? `/fan/${product.slug}#order` : "/fan/rechargeable-table-fan";
  const specs = product?.specs ?? {};
  const slowest = specs.runtimes?.[0];
  const zones = zoneSummary(options);

  return (
    <>
      {/* Hero */}
      <section className="bg-night text-white">
        <div className="mx-auto grid max-w-5xl items-center gap-8 px-4 pb-12 pt-6 sm:grid-cols-2 sm:pt-12">
          <div>
            <p className="text-sm font-semibold uppercase tracking-widest text-breeze">Rechargeable table fan with light</p>
            <h1 className="mt-3 text-4xl font-extrabold leading-tight sm:text-5xl">Cool air, even when the light goes.</h1>
            <p className="mt-5 text-4xl font-extrabold sm:text-5xl">
              {product?.price_kobo ? formatNaira(product.price_kobo) : <Placeholder>price</Placeholder>}
            </p>
            <p className="mt-3 text-lg text-white/90">
              {settings.homeDeliveryLine ?? <Placeholder>TO CONFIRM: delivery line</Placeholder>}
            </p>
            <OrderNowLink href={productHref} className="mt-6 w-full sm:w-auto" />
          </div>
          <HeroMedia
            mp4={settings.heroVideoMp4}
            webm={settings.heroVideoWebm}
            poster={settings.heroPoster}
            label="The Lumie fan running during a power cut"
          >
            {settings.heroPoster ? (
              // The poster is the largest image above the fold: plain <img> with
              // high priority so it paints first.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={settings.heroPoster}
                alt="The Lumie fan running during a power cut"
                fetchPriority="high"
                className="absolute inset-0 h-full w-full object-cover"
              />
            ) : (
              <FanIllustration className="absolute inset-0 h-full w-full" label="Blackout video coming soon" />
            )}
          </HeroMedia>
        </div>
      </section>

      {/* Quick facts (owner's figures only) */}
      <section className="mx-auto max-w-5xl px-4 py-12" aria-labelledby="facts">
        <h2 id="facts" className="text-2xl font-bold">
          Made for nights without light
        </h2>
        <ul className="mt-6 grid gap-4 sm:grid-cols-3">
          <li className="rounded-2xl bg-mist p-5">
            <p className="text-3xl font-extrabold">
              <Fact value={slowest?.hours != null ? `${slowest.hours} hrs` : null} need="NEED FACT: runtime on Speed 1" />
            </p>
            <p className="mt-1 text-muted">on the lowest speed, on one charge</p>
          </li>
          <li className="rounded-2xl bg-mist p-5">
            <p className="text-3xl font-extrabold">Built-in light</p>
            <p className="mt-1 text-muted">LED light, so you are not left in the dark</p>
          </li>
          <li className="rounded-2xl bg-mist p-5">
            <p className="text-3xl font-extrabold">
              <Fact value={specs.charge_time} need="NEED FACT: charge time" />
            </p>
            <p className="mt-1 text-muted">to charge fully</p>
          </li>
        </ul>
      </section>

      {/* Delivery and pay on delivery */}
      <section className="bg-mist" aria-labelledby="delivery">
        <div className="mx-auto max-w-5xl px-4 py-12">
          <h2 id="delivery" className="text-2xl font-bold">
            Delivery across Lagos. Pay when it arrives.
          </h2>
          <p className="mt-2 text-muted">Pay the rider in cash or by transfer. Lagos only.</p>
          <ul className="mt-6 divide-y divide-muted/20 rounded-2xl bg-white">
            {zones.map((zone) => (
              <li key={zone.name} className="flex items-center justify-between gap-4 px-5 py-3">
                <span>{zone.areas.join(", ")}</span>
                <span className="whitespace-nowrap font-bold">{formatNaira(zone.fee)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-sm text-muted">
            Area not listed? Order with pay on delivery and we&apos;ll confirm the fee on WhatsApp first. Ogun and Ibadan:
            prepaid only. <Link href="/delivery">Delivery details</Link>
          </p>
        </div>
      </section>

      {/* How ordering works */}
      <section className="mx-auto max-w-5xl px-4 py-12" aria-labelledby="how">
        <h2 id="how" className="text-2xl font-bold">
          How ordering works
        </h2>
        <ol className="mt-6 grid gap-4 sm:grid-cols-3">
          {[
            ["Order", "Choose your area and place your order in a minute. No account needed."],
            ["We confirm on WhatsApp", "We message you to confirm your order before we send it."],
            ["Pay on delivery", "Pay the rider when your fan arrives (Lagos), or pay online now."],
          ].map(([title, text], index) => (
            <li key={title} className="rounded-2xl border border-mist p-5">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-night font-bold text-glow">
                {index + 1}
              </span>
              <p className="mt-3 text-lg font-bold">{title}</p>
              <p className="mt-1 text-muted">{text}</p>
            </li>
          ))}
        </ol>
        <p className="mt-8">
          Questions? <Link href="/faq">Read the FAQ</Link>
        </p>
      </section>

      <WhatsAppButton number={settings.whatsappNumber} message="Hi Lumie, I'd like to order a rechargeable fan." />
    </>
  );
}
