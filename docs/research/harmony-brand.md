# Harmony brand: extracted from useharmony.ai (2026-12-06)

Source: the live site's stylesheet (`/_next/static/chunks/8cca9372a0174f83.css`) and `/images/logos/logo-mark.svg`. The site is built with Next.js, Tailwind and shadcn/ui; the redesign tokens use an `--rd-` prefix.

## Colours (redesign tokens)
| Token | Value | Role |
|---|---|---|
| `--rd-canvas` | `#fdfcfc` | page background (warm off-white) |
| `--rd-canvas-2` | `#ffffff` | raised background |
| `--rd-surface` / `--rd-sage` | `#f5f3f1` | soft panels |
| `--rd-frame` | `#f0efef` | frames |
| `--rd-hairline` | `#ebe8e4` | thin borders (warm) |
| `--rd-text` | `#4f4a45` | body text (warm grey-brown) |
| `--rd-muted` | `#6b655e` | secondary text |
| `--rd-ink` / `--rd-brand` | `#000000` | headings, logo, primary actions |

**Small accents seen in the stylesheet** (used sparingly):
- amber `#f99c00` / `#e2b93b` / `#a16207`
- blue `#1447e6` (shadcn sidebar-primary)
- red `#ff2357` / `#ff6568`

**shadcn base:** primary `#171717`, accent `#f5f5f5`, neutral greys.

## Type
- **Inter** for body and headings; heading weight **500**, not bold.
- **Geist Mono** for mono details.
- Heading sizes are fluid: h1 `clamp(2.5rem, 5vw+1rem, 4rem)`, h2 `clamp(1.875rem, 3vw+.75rem, 3rem)`, h3 `clamp(1.5rem, 2vw+.5rem, 2rem)`, h4 `clamp(1.125rem, 1.5vw+.25rem, 1.5rem)`.

## Shape and depth
| Item | Value |
|---|---|
| Radii | card 20px, panel 24px, inner 12px; shadcn base radius 5px (`.3125rem`) |
| Card shadow | `0 30px 60px -30px #00000073` (large, soft, low) |
| Ring | `inset 0 0 0 1px #00000013` (hairline outline instead of borders) |
| Gutters | 1.5rem / 2rem / 2.5rem (responsive) |

## Logo
- Black mark of **three stacked layers** (a top diamond plus two chevron layers), next to the word "Harmony".
- File: `/images/logos/logo-mark.svg` (21×18 viewBox).

## Character
Warm, quiet, monochrome. Off-white canvas, warm hairlines, black ink, very little colour, and soft large-radius cards. It fits the user's minimal direction well.

## For our app kit (light first, dark later)
- Map these to our brand tokens: `canvas`, `surface`, `hairline`, `text`, `muted`, `ink`, `accent`.
- Status colours need choosing within this restraint (done / late / blocked). The site's amber and red are candidates; a green for "done" isn't present on the site.
- The exact element design is the user's to do.
