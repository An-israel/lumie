import type { Metadata } from "next";
import { PreorderPrice } from "@/components/shop/product-card";
import { launchDateLabel } from "@/lib/preorder";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Fragment, Suspense } from "react";
import { AddToCartButton } from "@/components/cart/add-to-cart-button";
import { DeliveryChecker } from "@/components/site/delivery-checker";
import { FanIllustration } from "@/components/site/fan-illustration";
import { JsonLd } from "@/components/site/json-ld";
import { TrackOnView } from "@/components/pixels/track-on-view";
import { Prose } from "@/components/site/prose";
import { ProductGallery } from "@/components/shop/product-gallery";
import { categoryBySlug } from "@/lib/catalog/categories";
import { hasPlaceholderText } from "@/lib/catalog/publish";
import { WhatsAppButton, WhatsAppLink } from "@/components/site/whatsapp-button";
import { renderMarkdown, stripPlaceholderLines } from "@/lib/content";
import { getDeliveryOptions, getFaqs, getProductBySlug, getPublicSettings } from "@/lib/data/catalog";
import { publicEnv } from "@/lib/env.public";
import { formatNaira } from "@/lib/money";

// No generateStaticParams on purpose: a page prerendered at build time is
// served once, as built, after its cache tag expires, which would show an
// old price. The shell is static; product details stream from the data cache,
// which always reflects the latest price, stock and fees.

export async function generateMetadata({ params }: PageProps<"/fan/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const product = await getProductBySlug(slug);
  if (!product) return {};
  const price = product.price_kobo ? `, ${formatNaira(product.price_kobo)}` : "";
  const named = product.name;
  const summary = stripPlaceholderLines(product.description).split("\n")[0]?.replace(/[*_#]/g, "").trim();
  return {
    title: { absolute: `${named}${price} | Lumie` },
    description: `${summary || "Rechargeable, for power cuts."} Delivery across Lagos.`.slice(0, 160),
    alternates: { canonical: `/fan/${product.slug}` },
    // A page-level openGraph hides the site's default share image, so point
    // at it explicitly until there is a product photo.
    openGraph: { type: "website", siteName: "Lumie", locale: "en_NG", images: [product.images[0] ?? "/opengraph-image"] },
  };
}

export default function ProductPage({ params }: PageProps<"/fan/[slug]">) {
  return (
    <Suspense fallback={<div className="mx-auto min-h-[70vh] max-w-5xl px-4 py-6 sm:py-10" aria-busy="true" />}>
      <ProductDetails params={params} />
    </Suspense>
  );
}

async function ProductDetails({ params }: { params: PageProps<"/fan/[slug]">["params"] }) {
  const { slug } = await params;
  const product = await getProductBySlug(slug);
  if (!product || product.type !== "main") notFound();

  const [settings, options, faqs] = await Promise.all([getPublicSettings(), getDeliveryOptions(), getFaqs()]);
  const specs = product.specs;
  const inStock = product.available > 0;
  const orderable = inStock && product.price_kobo !== null;
  const productName = product.name;
  const productFaqs = faqs.filter((faq) => faq.show_on_product).slice(0, 3);
  const launchLabel = launchDateLabel(settings.launchAt);
  const lagosFees = options.filter((option) => option.state === "Lagos").map((option) => option.fee_kobo);
  const lowestLagosFee = lagosFees.length ? Math.min(...lagosFees) : null;
  const category = categoryBySlug(product.category);
  // Only rows with a value are shown: buyers never see a blank or a placeholder.
  // Runtime and box contents are optional: their rows show only when filled in.
  const runtimes = (specs.runtimes ?? []).filter((row) => typeof row.hours === "number");
  const details = [
    ["Fan size", specs.size_inch ? `${specs.size_inch} inch` : null],
    ["Battery", specs.battery_mah ? `${specs.battery_mah.toLocaleString("en-NG")} mAh` : null],
    ["Light", specs.light],
    ["Charge time", specs.charge_time],
    ["In the box", specs.in_the_box?.filter((item) => item.trim()).join(", ") || null],
    ["Size", specs.dimensions],
    ["Weight", specs.weight],
    ["Warranty", specs.warranty],
  ].filter((row): row is [string, string] => typeof row[1] === "string" && row[1].trim() !== "" && !hasPlaceholderText(row[1]));
  const description = stripPlaceholderLines(product.description);
  const displayName = productName;

  return (
    <>
      <div className="mx-auto max-w-5xl px-4 py-6 sm:py-10">
        <nav aria-label="Breadcrumb" className="text-sm text-muted">
          <Link href="/">Home</Link> <span aria-hidden="true">›</span> <Link href="/shop">Shop</Link>
          {category && (
            <>
              {" "}<span aria-hidden="true">›</span> <Link href={`/shop/${category.slug}`}>{category.name}</Link>
            </>
          )}
        </nav>

        <div className="mt-4 grid gap-8 sm:grid-cols-2">
          {/* 1. Gallery: swipe on mobile, arrows and thumbnails on larger screens */}
          {product.images.length > 0 ? (
            <ProductGallery images={product.images} name={displayName} />
          ) : (
            <div className="aspect-square w-full overflow-hidden rounded-2xl">
              <FanIllustration className="h-full w-full" />
            </div>
          )}

          <div id="order" className="scroll-mt-4">
            {/* 2. Title, price, stock */}
            <h1 className="text-3xl font-extrabold leading-tight">
              {productName}
            </h1>
            {product.price_kobo ? <PreorderPrice product={product} launchLabel={launchLabel} size="page" /> : null}
            <p className={`mt-2 font-semibold ${inStock ? "text-[#15803D]" : "text-ink"}`}>
              {inStock ? "In stock" : "Out of stock: chat with us on WhatsApp"}
            </p>

            {/* 3. Pay on delivery (or pre-order) badge and delivery checker */}
            <p className="mt-4 inline-flex items-center gap-2 rounded-full bg-night px-4 py-2 text-sm font-semibold text-white">
              <span aria-hidden="true" className="h-2 w-2 rounded-full bg-glow" />
              {launchLabel ? `Pre-order: pay online now, delivery from ${launchLabel}` : "Pay on delivery (Lagos)"}
            </p>
            <div className="mt-4">
              <DeliveryChecker options={options} launchLabel={launchLabel} />
            </div>

            <TrackOnView
              event="ViewContent"
              items={[{ id: product.id, name: product.name, quantity: 1, priceKobo: product.price_kobo }]}
              valueKobo={product.price_kobo}
            />
            {/* 4. Order now and WhatsApp */}
            <div className="mt-6 flex flex-col gap-3">
              {orderable ? (
                <AddToCartButton productId={product.id} className="w-full">{launchLabel ? "Pre-order now" : "Order now"}</AddToCartButton>
              ) : (
                <WhatsAppLink
                  number={settings.whatsappNumber}
                  message={`Hi Lumie, I'd like the ${displayName}. Is it back in stock?`}
                  className="inline-flex min-h-tap w-full items-center justify-center rounded-full bg-action px-8 text-lg font-bold text-action-ink no-underline"
                >
                  {inStock ? "Price coming soon: chat with us" : "Chat with us on WhatsApp"}
                </WhatsAppLink>
              )}
              <WhatsAppLink
                number={settings.whatsappNumber}
                message={`Hi Lumie, I have a question about the ${displayName}.`}
                className="text-center font-semibold"
              >
                Questions? Chat on WhatsApp
              </WhatsAppLink>
            </div>
          </div>
        </div>

        {description && (
          <section className="mt-12 max-w-2xl" aria-labelledby="about">
            <h2 id="about" className="text-2xl font-bold">About this product</h2>
            <Prose className="mt-4" html={renderMarkdown(description, options)} />
          </section>
        )}

        {/* 5. Runtime per speed (speeds without hours are left out) */}
        {runtimes.length > 0 && (
        <section className="mt-12" aria-labelledby="runtime">
          <h2 id="runtime" className="text-2xl font-bold">
            How long it runs on one charge
          </h2>
          <table className="mt-4 w-full max-w-md overflow-hidden rounded-2xl text-left">
            <caption className="sr-only">Runtime per speed</caption>
            <thead className="bg-night text-white">
              <tr>
                <th scope="col" className="px-4 py-3">Speed</th>
                <th scope="col" className="px-4 py-3">Runtime</th>
              </tr>
            </thead>
            <tbody className="bg-mist">
              {runtimes.map((row) => (
                <tr key={row.speed} className="border-t border-white">
                  <th scope="row" className="px-4 py-3 font-semibold">{row.speed}</th>
                  <td className="px-4 py-3">{row.hours} hours</td>
                </tr>
              ))}
            </tbody>
          </table>
          {specs.runtime_tested_by_lumie && <p className="mt-2 text-sm text-muted">Tested by Lumie.</p>}
        </section>
        )}

        {/* 6. Details: only the rows that have a value */}
        {details.length > 0 && (
        <section className="mt-12" aria-labelledby="details">
          <h2 id="details" className="text-2xl font-bold">Details</h2>
          <dl className="mt-4 grid max-w-2xl grid-cols-[auto_1fr] gap-x-6 gap-y-3">
            {details.map(([label, value]) => (
              <Fragment key={label}>
                <dt className="font-semibold">{label}</dt>
                <dd>{value}</dd>
              </Fragment>
            ))}
          </dl>
        </section>
        )}

        {/* 7. Delivery, pay on delivery, returns */}
        <section className="mt-12 rounded-2xl bg-mist p-6" aria-labelledby="delivery-info">
          <h2 id="delivery-info" className="text-2xl font-bold">Delivery and returns</h2>
          <ul className="mt-4 list-disc space-y-2 pl-5">
            {lowestLagosFee !== null && (
              <li>Delivery across Lagos from {formatNaira(lowestLagosFee)}, depending on your area.</li>
            )}
            {launchLabel ? (
              <li>Pre-order: pay online now. We deliver from {launchLabel}. Pay on delivery starts on {launchLabel}.</li>
            ) : (
              <li>Pay on delivery in Lagos: cash or transfer to the rider.</li>
            )}
            <li>We confirm every order on WhatsApp before dispatch.</li>
          </ul>
          <p className="mt-4">
            <Link href="/delivery">Delivery details</Link> · <Link href="/returns">Returns policy</Link>
          </p>
        </section>

        {/* 8. FAQ */}
        {productFaqs.length > 0 && (
          <section className="mt-12" aria-labelledby="product-faq">
            <h2 id="product-faq" className="text-2xl font-bold">Questions</h2>
            <div className="mt-4 divide-y divide-mist rounded-2xl border border-mist">
              {productFaqs.map((faq) => (
                <details key={faq.id} className="group px-5 py-4">
                  <summary className="min-h-tap cursor-pointer list-none font-semibold">{faq.question}</summary>
                  <Prose className="mt-2 text-muted" html={renderMarkdown(faq.answer, options)} />
                </details>
              ))}
            </div>
            <p className="mt-4"><Link href="/faq">All questions</Link></p>
          </section>
        )}
      </div>

      {/* Sticky order bar on mobile */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-mist bg-white/95 px-4 py-3 backdrop-blur sm:hidden">
        <div className="flex items-center justify-between gap-3">
          <p className="text-xl font-extrabold">{product.price_kobo ? formatNaira(product.price_kobo) : null}</p>
          {orderable ? (
            <AddToCartButton productId={product.id} className="px-6">{launchLabel ? "Pre-order" : "Order now"}</AddToCartButton>
          ) : (
            <a href="#order" className="inline-flex min-h-tap items-center rounded-full bg-action px-6 font-bold text-action-ink no-underline">
              {inStock ? (launchLabel ? "Pre-order" : "Order now") : "Out of stock"}
            </a>
          )}
        </div>
      </div>
      <WhatsAppButton
        raised
        number={settings.whatsappNumber}
        message={`Hi Lumie, I have a question about the ${displayName}.`}
      />

      <JsonLd
        data={[
          {
            "@context": "https://schema.org",
            "@type": "Product",
            name: displayName,
            brand: { "@type": "Brand", name: "Lumie" },
            ...(product.images.length ? { image: product.images } : {}),
            ...(product.price_kobo
              ? {
                  offers: {
                    "@type": "Offer",
                    priceCurrency: "NGN",
                    price: (product.price_kobo / 100).toFixed(0),
                    availability: inStock ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
                    url: `${publicEnv.siteUrl}/fan/${product.slug}`,
                  },
                }
              : {}),
          },
          {
            "@context": "https://schema.org",
            "@type": "BreadcrumbList",
            itemListElement: [
              { "@type": "ListItem", position: 1, name: "Home", item: publicEnv.siteUrl },
              { "@type": "ListItem", position: 2, name: "Shop", item: `${publicEnv.siteUrl}/shop` },
              ...(category ? [{ "@type": "ListItem", position: 3, name: category.name, item: `${publicEnv.siteUrl}/shop/${category.slug}` }] : []),
              { "@type": "ListItem", position: category ? 4 : 3, name: displayName, item: `${publicEnv.siteUrl}/fan/${product.slug}` },
            ],
          },
        ]}
      />
    </>
  );
}
