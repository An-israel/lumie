"use client";

import Image from "next/image";
import { useEffect, useState } from "react";

type NetworkInformation = { saveData?: boolean; effectiveType?: string };

const INTERVAL_MS = 5000;

/**
 * Home slideshow. The first photo is part of the first paint (it is the
 * largest image above the fold). The others load only after the page has
 * finished loading, and only on a good connection with motion allowed; then
 * each fades into the next. On Save-Data, a slow network or "reduce motion",
 * the first photo simply stays.
 */
export function HeroSlides({ slides, alt }: { slides: string[]; alt: string }) {
  const [ready, setReady] = useState(false);
  const [active, setActive] = useState(0);

  useEffect(() => {
    if (slides.length < 2) return;
    const connection = (navigator as Navigator & { connection?: NetworkInformation }).connection;
    const constrained = Boolean(connection?.saveData) || ["slow-2g", "2g", "3g"].includes(connection?.effectiveType ?? "");
    if (constrained || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const start = () => setReady(true);
    if (document.readyState === "complete") start();
    else window.addEventListener("load", start, { once: true });
    return () => window.removeEventListener("load", start);
  }, [slides.length]);

  useEffect(() => {
    if (!ready) return;
    const timer = setInterval(() => setActive((current) => (current + 1) % slides.length), INTERVAL_MS);
    return () => clearInterval(timer);
  }, [ready, slides.length]);

  return (
    <div className="absolute inset-0" role="group" aria-roledescription="slideshow" aria-label="Photos of the fan">
      {slides.map((src, index) =>
        index === 0 || ready ? (
          <Image
            key={src}
            src={src}
            alt={index === active ? alt : ""}
            fill
            priority={index === 0}
            loading={index === 0 ? undefined : "lazy"}
            sizes="(min-width: 1280px) 1180px, 100vw"
            className={`object-cover transition-[opacity,transform] duration-[1200ms] ease-out motion-reduce:transition-none ${
              index === active ? "scale-100 opacity-100" : "scale-[1.04] opacity-0"
            }`}
          />
        ) : null,
      )}
    </div>
  );
}
