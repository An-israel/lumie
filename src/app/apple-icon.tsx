import { ImageResponse } from "next/og";
import { LOGO_PATH, LOGO_VIEWBOX } from "@/components/brand/logo-path";

// Home-screen icon for iPhones (they don't use SVG icons).
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

const MARK = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${LOGO_VIEWBOX}"><path fill="#FFF47D" d="${LOGO_PATH}"/></svg>`;

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#0A1628" }}>
        <img width={116} height={116} alt="" src={`data:image/svg+xml;utf8,${encodeURIComponent(MARK)}`} />
      </div>
    ),
    size,
  );
}
