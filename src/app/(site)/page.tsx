import type { Metadata } from "next";
import Link from "next/link";
import { Placeholder } from "@/components/site/fact";
import { ProductGrid } from "@/components/shop/product-card";
import { CATEGORIES } from "@/lib/catalog/categories";
import { LogoMark } from "@/components/brand/logo";
import { HeroMedia } from "@/components/site/hero-media";
import { HeroSlides } from "@/components/site/hero-slides";
import { WhatsAppButton } from "@/components/site/whatsapp-button";
import { getDeliveryOptions, getPublicSettings, getShopProducts } from "@/lib/data/catalog";
import Image from "next/image";
import type { DeliveryOption } from "@/lib/data/types";
import { formatNaira } from "@/lib/money";
import { whatsappLink } from "@/lib/whatsapp";

function ArrowCircle({ className, diagonal = false }: { className: string; diagonal?: boolean }) {
  return (
    <span aria-hidden="true" className={`grid h-10 w-10 place-items-center rounded-full ${className}`}>
      <svg viewBox="0 0 24 24" className={`h-5 w-5 ${diagonal ? "-rotate-45" : ""}`} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M5 12h14M13 6l6 6-6 6" />
      </svg>
    </span>
  );
}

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
  const [products, settings, options] = await Promise.all([getShopProducts(), getPublicSettings(), getDeliveryOptions()]);
  const prices = products.map((p) => p.price_kobo).filter((p): p is number => p !== null);
  const fromPrice = prices.length ? Math.min(...prices) : null;
  const product = products.find((p) => p.images.length) ?? null;
  const tiles = CATEGORIES.map((c) => ({ ...c, items: products.filter((p) => p.category === c.slug) })).filter((c) => c.items.length);
  const picks = tiles.flatMap((c) => c.items.slice(0, tiles.length > 1 ? 2 : 8)).slice(0, 8);
  const zones = zoneSummary(options);
  const minFee = zones.length ? Math.min(...zones.map((z) => z.fee)) : null;
  const codAnywhere = zones.some((z) => z.cod);
  const whatsappHref = whatsappLink(settings.whatsappNumber, "Hi Lumie, I'd like to order a rechargeable fan.");
  const heroAlt = "The Lumie rechargeable fan";
  const hasVideo = Boolean(settings.heroVideoMp4 || settings.heroVideoWebm);
  // Slideshow photos first; then the blackout video; then the product photos; then the logo.
  const heroMedia = settings.heroSlides.length ? (
    <HeroSlides slides={settings.heroSlides} alt={heroAlt} />
  ) : hasVideo || settings.heroPoster ? (
    <HeroMedia
      mp4={settings.heroVideoMp4}
      webm={settings.heroVideoWebm}
      poster={settings.heroPoster}
      label="The Lumie fan running during a power cut"
      className="absolute inset-0"
    >
      {settings.heroPoster ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={settings.heroPoster} alt={heroAlt} fetchPriority="high" className="absolute inset-0 h-full w-full object-cover" />
      ) : null}
    </HeroMedia>
  ) : product?.images.length ? (
    <HeroSlides slides={product.images.slice(0, 4)} alt={heroAlt} />
  ) : (
    <div className="absolute inset-0 grid place-items-center">
      <div aria-hidden="true" className="absolute h-80 w-80 rounded-full bg-[radial-gradient(circle,rgba(255,244,125,0.35),transparent_65%)]" />
      <LogoMark className="relative h-40 w-40 text-glow sm:h-48 sm:w-48" label="Lumie" />
    </div>
  );

  return (
    <>
      {/* Hero (design B, owner's choice): blue stage, photo slideshow, real facts only */}
      <section className="px-2 pb-2 sm:px-3 sm:pb-3" aria-labelledby="hero-title">
        <div className="relative overflow-hidden rounded-[1.75rem] bg-action px-4 pt-9 text-center text-white sm:rounded-[2rem] sm:px-10 sm:pt-14">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-1/2 top-[-26rem] h-[56rem] w-[56rem] -translate-x-1/2 rounded-full bg-[radial-gradient(circle,rgba(0,229,255,0.35),transparent_60%)]"
          />
          <div className="relative">
            <p className="inline-flex items-center gap-2 rounded-full border border-white/30 bg-white/10 px-4 py-2 text-xs font-semibold uppercase tracking-[0.12em] sm:text-sm">
              <span aria-hidden="true" className="h-2 w-2 rounded-full bg-glow shadow-[0_0_12px_#fff47d]" />
              {settings.heroKicker ?? "Made for Lagos power cuts"}
            </p>
            <h1
              id="hero-title"
              className="mx-auto mt-6 max-w-5xl text-[2.9rem] font-extrabold leading-[0.98] tracking-[-0.045em] sm:text-7xl lg:text-8xl"
            >
              {settings.heroHeadline ?? "Light off."}{" "}
              <span className="block text-glow sm:inline">{settings.heroHeadlineAccent ?? "Breeze on."}</span>
            </h1>
            <p className="mx-auto mt-5 max-w-xl text-base leading-relaxed text-white/90 sm:text-lg">
              {settings.heroSubline ??
                "The rechargeable table fan with a built-in LED light. Order in a minute, we confirm on WhatsApp, and you pay when it arrives."}
            </p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <Link
                href="/shop"
                className="inline-flex min-h-14 items-center gap-3 rounded-full bg-glow py-2 pl-6 pr-2 text-lg font-bold text-night no-underline shadow-sm hover:brightness-95"
              >
                <span>Shop now{fromPrice ? ` · from ${formatNaira(fromPrice)}` : ""}</span>
                <ArrowCircle className="bg-night text-glow" />
              </Link>
              {whatsappHref && (
                <a
                  href={whatsappHref}
                  target="_blank"
                  rel="noopener"
                  className="hidden min-h-14 items-center gap-3 rounded-full bg-white py-2 pl-6 pr-2 font-bold text-night no-underline hover:brightness-95 sm:inline-flex"
                >
                  Chat on WhatsApp
                  <ArrowCircle className="bg-action text-white" diagonal />
                </a>
              )}
            </div>
            <p className="mt-4 text-sm text-white/90">
              {settings.homeDeliveryLine ?? <Placeholder>TO CONFIRM: delivery line</Placeholder>}
            </p>
          </div>

          <div className="relative mx-auto mt-8 h-[21rem] max-w-6xl overflow-hidden rounded-t-[1.5rem] bg-night sm:mt-10 sm:h-[26rem] sm:rounded-t-[1.75rem]">
            {heroMedia}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(0,102,255,0.35)_0%,transparent_30%,rgba(10,22,40,0.25)_100%)]"
            />
            {minFee != null && (
              <div className="absolute left-3 top-3 rounded-2xl bg-white px-4 py-3 text-left text-night shadow-lg sm:left-7 sm:top-7 sm:px-5 sm:py-4">
                <p className="text-sm sm:text-base">Lagos delivery from</p>
                <p className="text-2xl font-extrabold tracking-tight text-action sm:text-3xl">{formatNaira(minFee)}</p>
              </div>
            )}
            <div className="absolute bottom-7 left-7 hidden rounded-2xl bg-night/85 px-5 py-4 text-left shadow-lg backdrop-blur-sm sm:block">
              <p className="text-xl font-extrabold tracking-tight text-breeze">Confirmed on WhatsApp</p>
              <p>before we send it</p>
            </div>
            {codAnywhere && (
              <div className="absolute bottom-3 left-3 rounded-2xl bg-glow px-4 py-3 text-left text-night shadow-lg sm:bottom-7 sm:left-auto sm:right-7 sm:px-5 sm:py-4">
                <p className="text-lg font-extrabold tracking-tight sm:text-2xl">Pay on delivery</p>
                <p className="text-sm sm:text-base">Cash or transfer to the rider</p>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Shop by type */}
      {tiles.length > 0 && (
        <section className="mx-auto max-w-6xl px-4 py-12" aria-labelledby="types">
          <h2 id="types" className="text-2xl font-bold sm:text-3xl">Shop by type</h2>
          <ul className="mt-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {tiles.map((tile) => (
              <li key={tile.slug} className="group relative overflow-hidden rounded-2xl bg-night text-white">
                <div className="relative aspect-[4/3] sm:aspect-square">
                  {tile.items[0]?.images[1] || tile.items[0]?.images[0] ? (
                    <Image
                      src={(tile.items[0].images[1] ?? tile.items[0].images[0]) as string}
                      alt=""
                      fill
                      sizes="(min-width: 1024px) 280px, 50vw"
                      className="object-cover opacity-90 transition duration-300 group-hover:scale-105"
                    />
                  ) : null}
                  <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-night via-night/30 to-transparent" />
                </div>
                <div className="absolute inset-x-0 bottom-0 p-3 sm:p-4">
                  <Link href={`/shop/${tile.slug}`} className="text-base font-bold text-white no-underline after:absolute after:inset-0 sm:text-lg">
                    {tile.name}
                  </Link>
                  <p className="text-sm text-white/80">{tile.items.length} {tile.items.length === 1 ? "product" : "products"}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* A few from each type */}
      {picks.length > 0 && (
        <section className="mx-auto max-w-6xl px-4 pb-12" aria-labelledby="picks">
          <div className="flex items-end justify-between gap-4">
            <h2 id="picks" className="text-2xl font-bold sm:text-3xl">Shop the range</h2>
            <Link href="/shop" className="font-semibold">See everything</Link>
          </div>
          <div className="mt-6">
            <ProductGrid products={picks} />
          </div>
        </section>
      )}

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
