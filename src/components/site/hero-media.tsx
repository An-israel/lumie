"use client";

import { useEffect, useState, type ReactNode } from "react";

type NetworkInformation = { saveData?: boolean; effectiveType?: string };

function isConstrained(): boolean {
  const connection = (navigator as Navigator & { connection?: NetworkInformation }).connection;
  if (!connection) return false;
  return Boolean(connection.saveData) || ["slow-2g", "2g", "3g"].includes(connection.effectiveType ?? "");
}

/**
 * Hero video that never delays first paint: the poster (children) renders
 * first; the video is only mounted once the page has loaded and the browser
 * is idle. On Save-Data or a slow connection it shows a play button instead
 * of autoplaying.
 */
export function HeroMedia({
  mp4,
  webm,
  poster,
  label,
  children,
  className = "relative aspect-[4/5] w-full overflow-hidden rounded-2xl bg-night sm:aspect-square",
}: {
  mp4: string | null;
  webm: string | null;
  poster: string | null;
  label: string;
  children: ReactNode;
  className?: string;
}) {
  const hasVideo = Boolean(mp4 || webm);
  const [mode, setMode] = useState<"poster" | "button" | "video">("poster");

  useEffect(() => {
    if (!hasVideo) return;
    const start = () => setMode(isConstrained() ? "button" : "video");
    const schedule = () =>
      "requestIdleCallback" in window ? window.requestIdleCallback(start, { timeout: 3000 }) : globalThis.setTimeout(start, 1500);
    if (document.readyState === "complete") {
      schedule();
      return;
    }
    window.addEventListener("load", schedule, { once: true });
    return () => window.removeEventListener("load", schedule);
  }, [hasVideo]);

  return (
    <div className={className}>
      {mode !== "video" && children}
      {mode === "video" && (
        <video
          className="absolute inset-0 h-full w-full object-cover"
          autoPlay
          muted
          loop
          playsInline
          preload="none"
          poster={poster ?? undefined}
          aria-label={label}
        >
          {webm && <source src={webm} type="video/webm" />}
          {mp4 && <source src={mp4} type="video/mp4" />}
        </video>
      )}
      {mode === "button" && (
        <button
          type="button"
          onClick={() => setMode("video")}
          className="absolute inset-0 m-auto flex h-16 w-16 items-center justify-center rounded-full bg-white/90 text-night shadow-lg"
          aria-label="Play video (uses data)"
        >
          <svg viewBox="0 0 24 24" className="ml-1 h-7 w-7" fill="currentColor" aria-hidden="true">
            <path d="M8 5v14l11-7z" />
          </svg>
        </button>
      )}
    </div>
  );
}
