# Harmony's own product UI, measured (useharmony.ai, 2026-12-06)

**Source:**
- the two product shots on the homepage, "Intake inbox" and the agent builder "Referral follow-up agent"
- measured with computed styles in a headless browser at 1440 px, plus 2× captures
- marketing-page tokens are in `harmony-brand.md`

## Two palettes
- **Marketing pages are warm:** text `#4f4a45`, muted `#6b655e`, canvas `#fdfcfc`, panels `#f5f3f1`.
- **The product shots are slightly cooler and crisper:**

| Token | Value | Seen on |
|---|---|---|
| ink | `#1b1c1f` | list titles, card titles, block names |
| muted | `#62666d` | times, small labels ("Trigger", "Blocks"), the "6 new" pill |
| card | `#ffffff` | the product card |
| rail | `#fcfcfc` | the builder's left "Blocks" rail |
| selected row | soft grey band, ≈ `#f4f4f5` | the selected inbox row |
| hairline | ≈ `#e8e8e8`, 1 px | the card header rule and the footer rule |
| accent dot | blue ≈ `#3b5bdb` (the site's `#1447e6` family) | the dot in tag pills and in the "Live" pill |

**→ For generated apps:**
- warm page and panels from the brand
- product-cool ink and muted text on white pieces (this matches how Harmony's real tools look)
- blue only as a tiny dot or focus ring

## Type (Inter, variable)
| Role | Size / line | Weight |
|---|---|---|
| Card title ("Intake inbox") | 17/27 | **510** |
| Row title | 16/25.6 | 400 |
| Block title ("New referral arrives by fax") | 13/20.8 | 500 |
| Small label above a title ("Trigger", "Browser AI", "Blocks") | 11.5/18.4 | 510, muted |
| Buttons ("Test run", "Deploy") | 12.5/20 | 510 |
| Time column ("2m") | 14/22.4 | 400, muted |
| Big number ("60%") | ~52/52 | **400**, letter-spacing −0.02em |
| Caption under a big number | 17/23.8 | 400, warm muted |
| Section headings | 42 / 60 | **400** (not bold, not 500) |

Headings are large and **regular weight**; emphasis comes from size, never from bold.

## Shapes and spacing
- **Product card:** padding 28 × 30, radius **20**, shadow `0 30px 60px -30px rgba(0,0,0,.45)` (a long, soft drop below).
- **Inbox row:** height **46**, padding 10, radius **8**. The hover/selected state is a grey band across the full row. Columns: channel icon, title, tag pill, time.
- **Tag pill:** outlined hairline, fully rounded, a **6 px coloured dot** then the label, 13–14 px. Neutral count pill ("6 new"): surface fill, muted text.
- **Builder nodes:**
  - radius **12**, padding 10 × 12
  - a **1 px inset ring** `rgba(0,0,0,.08)` instead of a border, plus a faint shadow
  - an icon in a **small square tile** (surface fill, ~32 px); the primary node's tile is black with a white icon
- **Block list item:** height 38, padding 7 × 8, radius 9; a drag handle (⋮⋮) at the right in muted grey.
- **Drop slot:** 1 px **dashed** `rgba(0,0,0,.25)`, radius 12, white at 70%, "+ Drop block here" in muted 12.5 px.
- **Connectors:** a thin grey line with small open circles at each end.
- **Canvas:** a light **dot grid** (small grey dots, ~18 px apart). This is the same idea as Amphion's dot grid.
- **Buttons:**
  - primary = solid black, white text, radius ~8, height ~32
  - secondary = white with a hairline ring and a leading icon (▷ Test run)
- **Status pill "Live":** a hairline pill with a blue dot.
- **Footer status line:** the logo glyph in a black circle, then a bold subject + regular verb + bold object, then "· just now" muted. ("**Triage agent** routed **6 items to 3 queues** · just now.")

## Icons
Monoline, ~1.5 px stroke, lucide-style. Channel icons say what something is: printer = fax, envelope = email, globe = portal. Builder icons: document, browser window, microphone, branch, clock, bolt.

## Copy voice
Sentence case everywhere. Short noun phrases ("Intake inbox", "Drop block here", "Test run"). A middle dot separates a type from its subject ("Referral · Dr. Patel Pulmonology"). Times are compact ("2m", "just now").
