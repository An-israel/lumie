import { ImageResponse } from "next/og";

// Share image for every page without its own (the fan on the night
// background, brief section 14). Built from the same artwork as the
// placeholder illustration; it states no facts, prices or claims.
export const alt = "Lumie rechargeable table fan with light, on a night background";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const FAN = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-10 -45 420 445">
<defs><radialGradient id="g" cx="50%" cy="38%" r="50%"><stop offset="0%" stop-color="#FFC94D" stop-opacity="0.55"/><stop offset="100%" stop-color="#0F1B2D" stop-opacity="0"/></radialGradient></defs>
<circle cx="200" cy="150" r="190" fill="url(#g)"/>
<circle cx="200" cy="160" r="92" fill="#16263D" stroke="#3FA9F5" stroke-width="4"/>
<g fill="#3FA9F5" opacity="0.9"><ellipse cx="200" cy="118" rx="18" ry="38"/><ellipse cx="200" cy="118" rx="18" ry="38" transform="rotate(120 200 160)"/><ellipse cx="200" cy="118" rx="18" ry="38" transform="rotate(240 200 160)"/></g>
<circle cx="200" cy="160" r="12" fill="#FFC94D"/>
<rect x="188" y="252" width="24" height="70" rx="8" fill="#16263D" stroke="#3FA9F5" stroke-width="3"/>
<rect x="130" y="318" width="140" height="26" rx="13" fill="#16263D" stroke="#3FA9F5" stroke-width="3"/>
</svg>`;

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", background: "#0F1B2D", color: "#fff", padding: "0 72px" }}>
        <img width={440} height={466} alt="" src={`data:image/svg+xml;utf8,${encodeURIComponent(FAN)}`} />
        <div style={{ display: "flex", flexDirection: "column", marginLeft: 40, flex: 1 }}>
          <div style={{ fontSize: 96, fontWeight: 800, color: "#FFC94D" }}>Lumie</div>
          <div style={{ fontSize: 52, fontWeight: 700, marginTop: 12, lineHeight: 1.15 }}>Rechargeable table fan with light</div>
          <div style={{ fontSize: 34, marginTop: 24, opacity: 0.85 }}>For power cuts in Lagos</div>
          <div style={{ fontSize: 34, marginTop: 6, opacity: 0.85 }}>Pay on delivery in Lagos</div>
        </div>
      </div>
    ),
    size,
  );
}
