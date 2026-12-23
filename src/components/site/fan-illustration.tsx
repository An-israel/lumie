// Placeholder artwork until the owner's product photos and video arrive:
// a table fan with its built-in light, on the night background.
export function FanIllustration({ className, label = "Product photo coming soon" }: { className?: string; label?: string }) {
  return (
    <svg viewBox="0 0 400 400" role="img" aria-label={label} className={className}>
      <defs>
        <radialGradient id="glow" cx="50%" cy="38%" r="55%">
          <stop offset="0%" stopColor="#FFF47D" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#0A1628" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="400" height="400" fill="#0A1628" />
      <circle cx="200" cy="150" r="190" fill="url(#glow)" />
      <g fill="none" stroke="#00E5FF" strokeWidth="3" strokeLinecap="round" opacity="0.7">
        <path d="M60 120c30-14 60-14 90 0" />
        <path d="M250 104c30-14 60-14 90 0" />
        <path d="M70 175c26-12 52-12 78 0" />
      </g>
      <circle cx="200" cy="160" r="92" fill="#122440" stroke="#00E5FF" strokeWidth="4" />
      <g fill="#00E5FF" opacity="0.9">
        <ellipse cx="200" cy="118" rx="18" ry="38" />
        <ellipse cx="200" cy="118" rx="18" ry="38" transform="rotate(120 200 160)" />
        <ellipse cx="200" cy="118" rx="18" ry="38" transform="rotate(240 200 160)" />
      </g>
      <circle cx="200" cy="160" r="12" fill="#FFF47D" />
      <rect x="188" y="252" width="24" height="70" rx="8" fill="#122440" stroke="#00E5FF" strokeWidth="3" />
      <rect x="130" y="318" width="140" height="26" rx="13" fill="#122440" stroke="#00E5FF" strokeWidth="3" />
      <text x="200" y="384" textAnchor="middle" fill="#FFFFFF" fillOpacity="0.7" fontSize="16" fontFamily="sans-serif">
        {label}
      </text>
    </svg>
  );
}
