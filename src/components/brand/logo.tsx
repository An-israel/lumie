import { LOGO_PATH, LOGO_VIEWBOX } from "./logo-path";

/** The logo symbol in the current text colour. Decorative unless given a label. */
export function LogoMark({ className = "", label }: { className?: string; label?: string }) {
  return (
    <svg viewBox={LOGO_VIEWBOX} className={className} fill="currentColor" role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <path d={LOGO_PATH} />
    </svg>
  );
}

/** Symbol plus the name, for the header and footer. */
export function Logo({ className = "", markClassName = "text-glow", textClassName = "" }: { className?: string; markClassName?: string; textClassName?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <LogoMark className={`h-7 w-7 shrink-0 ${markClassName}`} />
      <span className={`font-extrabold tracking-tight ${textClassName}`}>Lumie</span>
    </span>
  );
}
