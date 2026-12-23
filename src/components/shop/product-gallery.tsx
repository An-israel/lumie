"use client";

import Image from "next/image";
import { useRef, useState } from "react";

/**
 * Product photos: swipe on phones (CSS scroll snap), arrows and thumbnails on
 * larger screens. Only the first photo loads with high priority.
 */
export function ProductGallery({ images, name }: { images: string[]; name: string }) {
  const track = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);

  const go = (index: number) => {
    const el = track.current;
    if (!el) return;
    const next = (index + images.length) % images.length;
    el.scrollTo({ left: next * el.clientWidth, behavior: "smooth" });
    setActive(next);
  };

  return (
    <div>
      <div className="relative">
        <div
          ref={track}
          onScroll={(e) => {
            const el = e.currentTarget;
            setActive(Math.round(el.scrollLeft / Math.max(1, el.clientWidth)));
          }}
          className="flex snap-x snap-mandatory overflow-x-auto rounded-2xl [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          aria-label="Product photos"
          aria-roledescription="carousel"
          role="region"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight") go(active + 1);
            if (e.key === "ArrowLeft") go(active - 1);
          }}
        >
          {images.map((src, index) => (
            <div key={src} className="relative aspect-square w-full flex-none snap-center overflow-hidden bg-mist" aria-label={`Photo ${index + 1} of ${images.length}`} role="group" aria-roledescription="slide">
              <Image
                src={src}
                alt={index === 0 ? name : `${name}, photo ${index + 1}`}
                fill
                sizes="(min-width: 640px) 480px, 100vw"
                priority={index === 0}
                className="object-cover"
              />
            </div>
          ))}
        </div>
        {images.length > 1 && (
          <>
            <button type="button" onClick={() => go(active - 1)} aria-label="Previous photo" className="absolute left-2 top-1/2 hidden h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-white/90 text-night shadow sm:grid">
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>
            </button>
            <button type="button" onClick={() => go(active + 1)} aria-label="Next photo" className="absolute right-2 top-1/2 hidden h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-white/90 text-night shadow sm:grid">
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
            </button>
            <p className="absolute bottom-3 right-3 rounded-full bg-night/80 px-3 py-1 text-xs font-semibold text-white" aria-live="polite">
              {active + 1} / {images.length}
            </p>
          </>
        )}
      </div>
      {images.length > 1 && (
        <ul className="mt-3 flex gap-2" aria-label="Choose a photo">
          {images.map((src, index) => (
            <li key={src}>
              <button
                type="button"
                onClick={() => go(index)}
                aria-label={`Show photo ${index + 1}`}
                aria-current={index === active ? "true" : undefined}
                className={`relative block h-16 w-16 overflow-hidden rounded-xl border-2 ${index === active ? "border-action" : "border-transparent opacity-70"}`}
              >
                <Image src={src} alt="" fill sizes="64px" className="object-cover" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
