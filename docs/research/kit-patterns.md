# Kit patterns: Claude's synthesis (2026-12-06)

The spec the kit is built from. Every choice names its source. Where a source is overruled, the reason is given.

**Sources:**
- Harmony's own product UI, measured: `harmony-ui.md`
- 22 design-system docs: `design-systems.md`
- 21 GitHub repos (design-system source, product UIs, animation): `source-products-motion.md`
- galleries, AI-pattern libraries, block libraries and type: `product-design-sources.md`
- Dribbble shots reviewed by eye
- the user's philosophy: `../DESIGN.md`

## 1. The idea: Harmony's product language, applied to small tools
Harmony's own screens already show the voice:
- quiet white pieces on a warm page
- one-line rows that name things plainly ("Referral · Dr. Patel Pulmonology")
- a small coloured dot as the only colour
- a status line written as a sentence ("**Triage agent** routed **6 items to 3 queues** · just now")
- a dot-grid canvas

Generated apps should feel like they were made by the same team. **The one bold move is the sentence-style status line:** every data piece ends with one plain sentence about its state ("17 waiting, 4 overdue. Updated 2 min ago."). No dashboard kit does this; Harmony's product does.

## 2. Tokens

### Colour
| Token | Value | Source / reason |
|---|---|---|
| `page` | `#fdfcfc` | Harmony canvas |
| `piece` | `#ffffff` | Harmony product card |
| `well` | `#f5f3f1` | Harmony panel: table headers, inputs, icon tiles |
| `ring` | `rgba(0,0,0,.08)` inset 1 px | Harmony nodes use an inset ring, not a border |
| `rule` | `#ecebea` | row and section dividers (a warm version of Harmony's card rule) |
| `ink` | `#1b1c1f` | Harmony product ink |
| `text` | `#3f4146` | body text on pieces (between ink and muted; 10:1 on white) |
| `muted` | `#62666d` | Harmony product muted (5.9:1 on white, so it passes AA) |
| `field-edge` | `rgba(0,0,0,.24)` | **overrules Harmony's .08 for inputs:** WCAG asks control boundaries to be identifiable; fill + a stronger edge does it without heavy borders |
| `focus` | 2 px `ink` outline, 2 px offset | Radix source; black matches Harmony's primary button |
| `accent` | `#3b5bdb` | Harmony's tag-dot blue; used only as a dot, a link underline or a selection mark |

**Status** (dot + word, never colour alone). These are the **user's choice at the checkpoint**:
- **Option A, earthy** (Codex's AA-checked accents): done `#3f6b50` · waiting `#8a5a14` · blocked `#a33a32` · info `#41647c` · neutral `#6b655e`
- **Option B, Harmony-bright dots:** done `#1f9d55` · waiting `#d97706` · blocked `#e5484d` · info `#3b5bdb` · neutral `#9a9da3`. The dots are 6 px graphics needing 3:1, and the words stay ink, so text contrast is unaffected.
- **Overdue rows get a faint wash `#fdf4f3`** (from the Dribbble "Approvals" queue), plus the word "overdue". Never the wash alone.

### Type: Inter variable + Geist Mono
| Role | Size / line | Weight | Source |
|---|---|---|---|
| App title | 22/28 | 510 | Harmony card titles use 510; regular for anything ≥ 40 |
| Piece title | 15/22 | 510 | Harmony card title is 17 on marketing; tools are denser |
| Body / table data | 14/20 | 400 | converging DS value (shadcn, Primer, Carbon, Fluent) |
| Row title in lists and queues | 15/22 | 450 | Harmony rows are 16/400; slightly smaller and heavier for scanning |
| Label above a value; column header | 12/16 | 510, `muted` | Harmony's small labels (11.5/510); **sentence case, never caps** |
| Big number | 36–52/1.0 (container-scaled) | 400, −0.02em | Harmony "60%"; **regular weight, never bold** |
| Caption under a number | 13/18 | 400, `muted` | Harmony |
| IDs, codes, timestamps | Geist Mono 12.5/16 | 400 | "mono means: this is an identifier" (type research) |

**Numbers:**
- `font-variant-numeric: tabular-nums` in every table, tile and result (Butterick, Tremor)
- right-aligned in columns
- one precision per column
- thousands separators
- units after the value in `muted`

### Space, size, shape
- **Spacing:** 4 · 8 · 12 · 16 · 24 · 32 · 48 (Radix, Primer, Ant converge).
- **Pieces:**
  - padding 20 (desktop), 16 (phone)
  - gap 16 between pieces on the grid
- **Controls:**
  - buttons 32 high on desktop (Harmony's ~32; shadcn 32/36/40)
  - inputs 36 on desktop
  - **44 on touch screens** (`pointer: coarse`, as in Primer's coarse-pointer minimum)
  - **Overruled:** the government systems' 48 px desktop inputs. Too heavy for staff tools at desks; touch still gets 44.
- **Rows:**
  - **44 default** (Harmony 46; Codex's 44 comfortable)
  - **36 compact** for tables with many columns; rows grow to wrap, never truncate key fields
- **Radius:**
  - pieces **12** (Harmony nodes)
  - rows and controls **8** (Harmony rows)
  - pills fully round
  - Harmony's 20 is for big marketing cards, too soft for a dense grid
- **Elevation:** the inset ring only. **No drop shadows on pieces** (Harmony's long shadow is for a hero card). Popovers get one soft shadow.

## 3. Pieces
Each piece is a finished object with the same anatomy:
- a header (title, plus optional scope like "This week" and actions on the right)
- the body
- the **status line** footer (one sentence, `muted`, with a mono timestamp)

**All data pieces ship four states:** loading (a skeleton of the real shape), empty, error and done.

| Piece | Spec | Sources |
|---|---|---|
| **Table** | Header row in `well`, 12/510 muted sentence-case labels; sort by clicking a header (arrow shows the active sort only); identifying column first; numbers right-aligned and tabular; sticky header when scrolling inside the piece. Rows 44 with hairline dividers; hover = a faint band (Harmony's selected row); a row click opens the detail and checkboxes or menus never navigate. Filter chips above ("Payer ▾", "+ Filter"); active filters always visible with "Clear". Footer: "Showing 40 of 312, oldest first." + paging. **Phone:** each row becomes a stacked label/value card. | Cloudscape, Carbon, Pajamas, SaaSFrame, Dribbble "companies", Plane |
| **Work queue** (list + detail) | Left: tabs with counts (separate tabs: "Needs review 12", "Overdue 4", "Done today 31"), search + 1–2 filters, a sort chip ("Oldest first"). Rows: title · `Type · Subject` line, mono ID, outlined reason pills, a due column in words ("2h left", "1d overdue"), a primary row action. Right: the detail (label/value pairs, then activity) with the main actions pinned at the bottom. **Keyboard:** J/K to move, Enter to open, plus one key per main action, shown in the footer. **Phone:** list → full-screen detail with Back, keeping the list position. | Dribbble "Approvals", Plane peek, Twenty, Harmony inbox |
| **List** | Harmony inbox rows exactly: channel/type icon in a 28 px `well` tile, title, an outlined tag pill with a dot, compact time on the right. | Harmony |
| **Detail view** | Label/value pairs in two columns on desktop, one on phones (label above value); groups with small headings; "Edit" opens the same fields as a form; mono for IDs. | Radix data list, Supabase row editor, Dribbble "Glance" |
| **Number** | Label (12/510), big number (regular), unit, comparison ("↑ 4 pts vs last week": the arrow plus words, never colour alone), scope on the header ("This week"); optional 40 px sparkline in `ink` at 60%. **Missing data reads "No data yet", never 0.** | Harmony stats, Mantine stat, Tremor KPI, SaaSFrame |
| **Chart** | One series in `ink`; a comparison series dashed in `muted`; a target line dashed with a label ("Target 60%"); bars start at zero; axis labels 12 muted; gridlines `rule`; a tooltip in a white box with the ring and tabular values; a hidden data table for screen readers. More categories only when labelled; never a rainbow. | Carbon dataviz, Tremor, Dribbble "Glance" |
| **Form / steps** | Labels above fields; hints under labels; widths match the answer; errors on submit (not on blur) with a summary at the top that takes focus. Steps read "Step 2 of 4 · Contact details" with Back / Continue; answers are kept when moving back. Long forms use steps, tabs or sections (locked decision). | GOV.UK, NHS, USWDS, Formbricks |
| **Result** (calculators) | The answer as a big number with unit, a plain sentence explaining it ("About **235 hours** saved a month at 800 referrals"), the assumptions listed small, "Change inputs". Before inputs: "Enter numbers to see the result", never a fake 0. | Codex synthesis, Ant statistic |
| **Search / filter** | A labelled search plus chips; it searches the whole collection, not just the visible page; a count of matches. | Cloudscape, Dub |
| **Checklist** | Checkbox rows with the whole row clickable; progress "3 of 7 done" in the header; done items stay in place, struck through in `muted`. | GOV.UK task list |
| **Timeline** | One vertical line; each event = mono time, a sentence ("**Clinic** re-sent the signed order"), an optional pill. Newest first, said once in the header. | Harmony status line, Mantine |
| **Card list** | Only for small collections with rich content; same field order on every card; one destination per card. **Never the default** (uniform card grids are a slop tell). | Cloudscape card view, no-slop rule |
| **Status pill** | Outlined hairline pill, a 6 px dot, ink text, 12.5/510. | Harmony tags |
| **Progress** | A thin 4 px bar in `ink` on `well` plus words ("3 of 5 sections"). | Cloudscape |
| **Buttons** | Primary solid ink with white text; secondary white with the ring and an optional leading icon; quiet = text only. Verb first ("Add referral", "Mark reviewed"). Disabled while saving, with a spinner inside. | Harmony (Deploy / Test run), Polaris |
| **Tabs** | Underline tabs with counts; arrow-key navigation. | APG tabs, Dribbble "Approvals" |

### The four states (one contract for every data piece)
- **Loading:** a skeleton in the piece's real shape. Never "No results" while fetching.
- **Empty, said differently by cause:**
  - nothing yet: "No referrals yet. They'll appear here as faxes arrive."
  - no match: "No referrals match these filters. Clear filters."
  - no access: "You don't have access to this data."
  - queue done: "All caught up. Nothing waiting."
- **Error:** what failed, plus one action ("Couldn't load referrals. Try again"). Existing data stays visible if a refresh fails.
- **Sample data:** a small "Sample data" pill in the header (locked decision).

## 4. Motion (functional only)
| What | Duration | Easing |
|---|---|---|
| row added / removed | 160 ms height + fade | (.2,0,.38,.9) Carbon productive |
| detail panel opens | 220 ms slide ≤ 8 px + fade | Carbon entrance |
| toast | 240 ms | Sonner-like |
| step change | 150 ms fade, ≤ 8 px | |
| number changes | **immediate** (no counting up) | Kowalski: final values show at once |
| piece moved on the grid | follows the pointer; settles with a spring (tension 170, friction 26, clamped) | React Spring default |

**Rules:**
- No stagger (or at most 20 ms across five items).
- Nothing animates on typing, repeated selection or routine refresh.
- `prefers-reduced-motion` removes travel, scale and springs.

## 5. Phones (generated apps must work on phones)
- Pieces stack in reading order (locked).
- Tables become stacked cards; queues become list → full-screen detail.
- Targets are 44.
- Piece padding drops to 16; numbers scale down with container queries.

## 6. For the builder (later steps, recorded now)
- **Footprints:** each version shows the request that made it; clicking it reloads that request (Shape of AI).
- **Progress as a ticked list of real steps** ("Planning the screen ✓ · Building the table ✓ · Checking it opens…"). This is locked item A, and Dribbble's agent to-do list matches it.
- **Suggestions under the empty bar,** drawn from the test-set requests, never templates.
- **Quote-and-ask:** select part of an answer or a piece and ask about it (Dribbble AI chat, Shape of AI "inline action"). It matches "answers point at the app".

## 7. Deliberately avoided
- purple or indigo defaults
- glow and shimmer (Magic UI, Aceternity)
- uniform rounded card grids
- caps eyebrows
- bold big numbers
- count-up animations
- device mockups
- rainbow charts
- placeholder-only labels
- truncated names or amounts
- "Read more" links
- colour-only status
