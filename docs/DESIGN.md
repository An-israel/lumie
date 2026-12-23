# Design notes

Idea: "Cool air, even when the light goes." Calm, night-friendly, mobile-first.

## Brand

Logo and colours are the owner's (2026-12-23). The logo symbol is a square
burst of rays around a round centre; files are in `docs/brand/` (SVG and
PNG, on navy, on white, transparent, profile photo) and the code uses
`src/components/brand/logo.tsx`.

- On navy (header, footer, admin bar, share image, favicon): yellow symbol, white "Lumie".
- On white (admin sign-in, the logo-on-white file): blue symbol, navy "Lumie".
- Favicon and WhatsApp/profile photo: yellow symbol on a navy square.

## Colour tokens and contrast (WCAG AA)

| Token | Hex | Use |
|---|---|---|
| night | `#0A1628` | Header, hero, footer, dark sections |
| glow | `#FFF47D` | The light: logo on navy, highlights (with night text) |
| action / breeze-strong | `#0066FF` | "Order now" button, links and focus rings on white |
| breeze | `#00E5FF` | The air motif; text on navy only |
| white, mist, ink, muted | `#FFFFFF`, `#F6F8FB`, `#1A1F2B`, `#5B6472` | Pages, alternate sections, body and secondary text |

| Pair | Ratio | Use |
|---|---|---|
| ink `#1A1F2B` on white | 16.47 | Body text |
| ink on mist `#F6F8FB` | 15.48 | Body text in alternate sections |
| muted `#5B6472` on white | 5.98 | Secondary text |
| muted on mist | 5.62 | Secondary text in alternate sections |
| white on night | 18.13 | Header, hero, footer |
| breeze on night | 11.79 | Highlights and links on dark sections |
| glow on night | 15.96 | Logo, light motif |
| night on glow | 15.96 | Placeholders, notices, TEST MODE bar |
| **white on action `#0066FF`** | **4.83** | The "Order now" button text (bold, large) |
| action against night | 3.75 | Button edge on dark sections (non-text, needs 3:1) |
| breeze-strong on white | 4.83 | Links on white |
| breeze-strong on mist | 4.54 | Links in alternate sections (mist was lightened from `#F3F6FA` so the brand blue passes) |

Pairs that fail and are not used:

| Pair | Ratio | Instead |
|---|---|---|
| breeze on white | 1.54 | breeze-strong for links; breeze only on night |
| glow on white | 1.14 | Glow never used as text or a button on white |

## Home hero (owner's choice: design B, "Blue stage")

- White header with the blue logo; a rounded brand-blue block with a soft cyan glow.
- Small pill line, then a two-part headline: white, then yellow (Admin → Content → Home page).
- One yellow "Order now · price" pill (night text, 15.96:1). A white "Chat on WhatsApp" pill
  appears on larger screens once the WhatsApp number is set.
- A rounded photo frame with the slideshow (Admin → Content → Slideshow photos, up to 6).
  Photos fade into each other every 5 s. The first photo is the page's main image and
  loads first; the rest load after the page has loaded, and not at all on Save-Data, a slow
  connection or "reduce motion".
- No slideshow photos: the blackout video or poster, then the product photos, then the logo.
- Floating cards show only real data: the cheapest Lagos delivery fee, pay on delivery
  (only while a zone allows it) and WhatsApp confirmation. No ratings, counts or invented
  numbers.

## Rules

- System fonts only; body text at least 16px; prices large and bold.
- One call to action per screen; tap targets at least 48px.
- Sticky "Order now" bar on the product page; the WhatsApp button never covers it.
- No pop-ups. Motion respects `prefers-reduced-motion`.
