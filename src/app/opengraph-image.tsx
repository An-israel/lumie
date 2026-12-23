import { ImageResponse } from "next/og";
import { LOGO_PATH, LOGO_VIEWBOX } from "@/components/brand/logo-path";

// Share image for every page without its own (brief section 14), in the
// owner's brand colours. It states no facts, prices or claims.
export const alt = "Lumie: rechargeable table fan with light";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const mark = (fill: string) =>
  `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${LOGO_VIEWBOX}"><path fill="${fill}" d="${LOGO_PATH}"/></svg>`)}`;

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", background: "#0A1628", color: "#fff", padding: "0 80px" }}>
        <div style={{ display: "flex", width: 420, height: 420, alignItems: "center", justifyContent: "center", borderRadius: 48, background: "radial-gradient(circle, rgba(255,244,125,0.28) 0%, rgba(10,22,40,0) 70%)" }}>
          <img width={340} height={340} alt="" src={mark("#FFF47D")} />
        </div>
        <div style={{ display: "flex", flexDirection: "column", marginLeft: 64, flex: 1 }}>
          <div style={{ fontSize: 104, fontWeight: 800, letterSpacing: -2 }}>Lumie</div>
          <div style={{ fontSize: 50, fontWeight: 700, marginTop: 12, lineHeight: 1.15 }}>Rechargeable table fan with light</div>
          <div style={{ fontSize: 34, marginTop: 24, color: "#00E5FF" }}>For power cuts in Lagos</div>
          <div style={{ fontSize: 34, marginTop: 6, color: "#00E5FF" }}>Pay on delivery in Lagos</div>
        </div>
      </div>
    ),
    size,
  );
}
