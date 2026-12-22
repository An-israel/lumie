# Design notes

Idea: "Cool air, even when the light goes." Calm, night-friendly, mobile-first.

## Colour tokens and contrast (WCAG AA)

| Pair | Ratio | Use |
|---|---|---|
| ink `#1A1F2B` on white | 16.47 | Body text |
| ink on mist `#F3F6FA` | 15.20 | Body text in alternate sections |
| muted `#5B6472` on white | 5.98 | Secondary text |
| muted on mist | 5.52 | Secondary text in alternate sections |
| white on night `#0F1B2D` | 17.28 | Header, hero, footer |
| breeze `#3FA9F5` on night | 6.75 | Highlights on dark sections |
| glow `#FFC94D` on night | 11.29 | Light motif, small accents |
| **night on action `#1DB954`** | **6.68** | The "Order now" button text |
| breeze-strong `#0A66A8` on white | 6.04 | Links on white |
| breeze-strong on mist | 5.57 | Links in alternate sections |

Pairs that fail and are not used:

| Pair | Ratio | Instead |
|---|---|---|
| white on action | 2.59 | Night text on the green button |
| breeze on white | 2.56 | breeze-strong for links; breeze only as a motif or on night |
| glow on white | 1.53 | Glow never used as text on white |

## Rules

- System fonts only; body text at least 16px; prices large and bold.
- One call to action per screen; tap targets at least 48px.
- Sticky "Order now" bar on the product page; the WhatsApp button never covers it.
- No pop-ups. Motion respects `prefers-reduced-motion`.
