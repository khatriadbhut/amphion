# Amphion UI standards

**The living standard for everything people see in Amphion:** the builder, the kit, and every generated app.
- Kept in step with the briefs in `docs/DECISIONS.md`; when a brief changes, this file changes in the same step.
- The generation prompt's design rules are taken from here.

## The user's design philosophy (applies to everything)
1. **Minimal but highly functional.** Few elements, each doing several jobs. Fold controls into what already exists, with no explanatory copy, and keep every feature.
2. **Plain words.** Labels a layman understands, written the way a person would say them. Specifics (names, numbers, dates) over generic claims.
3. **No AI slop.** Never use:
   - purple gradients
   - a centred hero with two buttons
   - three icon cards, or uniform rounded cards
   - caps eyebrows, or fade-up on everything
   - emoji or glyph icons
   - "A · B · C" strings, or → on every link
   - em dashes or rule-of-three copy

   The test: "would this fit any other product?" If yes, change it.
4. **Authored, not generic.** Take craft from the design library (type, composition, texture, micro-detail) and translate it into the product's voice. One bold move per screen; no template kit.
5. **Every element is finished on the first try.** Fewer elements done properly beat many basic ones.
6. **Use the product's own design language.**
7. **Material and depth where the product calls for it.** For Amphion, that's the builder's Obsidian surface (locked 2026-12-07).
8. **Nothing covers the main thing; controls never jump between views;** one monoline icon set.
9. **Everything placed for a reason.**
10. **A written standard, judged at real size, with real input.**
11. **The user decides scope and the exact element design.** Claude proposes directions with visuals and a recommendation.

## References (the user, 2026-12-06)
Harmony itself, ~20 open-source design systems and open design libraries online; no personal defaults. Every kit choice names its source in `docs/research/kit-patterns.md`.

## Two looks, kept separate (locked)
| | Builder (the tool for makers) | Generated apps (the tools staff use daily) |
|---|---|---|
| Look | **Obsidian** (direction 2 of the prototype, locked 2026-12-07) | **Harmony's own brand** (useharmony.ai): warm, quiet, monochrome |
| Theme | dark Obsidian, including the sealed preview | **light** when opened by staff; **dark** in the builder via `theme=dark` |
| Devices | desktop-first (hover allowed) | must work on phones (stack in reading order) |

## Builder (from the UI brief)
- **The bar:**
  - A chat bar sits in the middle of an empty screen. On send it shrinks into a blob, drops to the bottom and opens again.
  - It carries: input, start questions, step-by-step progress with the time-budget arc, the failure state, the patient-name warning, and a caption line for the latest exchange.
- **Conversation:**
  - The card opens above the bar, capped at 240 px or 30% of the screen; the preview never resizes by itself.
  - Hovering the caption peeks; clicking keeps it open until a click elsewhere.
  - A history sheet; a "More room" toggle; answers point at the part of the app they're about.
- **Dock (left, magnifying):** My apps, About, Data, Code, Share (Team / Prospect link), Connections, Settings.
- **Versions ring:** Live/Draft tags, scrub to preview, Restore (draft only), Publish with checks, crash state.
- **Canvas:**
  - The sealed preview, the version label and Arrange mode.
  - **Only one app live on a page** (security rule); thumbnails are images.
- One toast line.

## Generated apps: tokens (full spec and sources: `docs/research/kit-patterns.md`)
| Token | Value | Use |
|---|---|---|
| `page` | `#fdfcfc` | the page (Harmony's warm canvas) |
| `piece` | `#ffffff` | pieces |
| `well` | `#f5f3f1` | table headers, inputs, icon tiles |
| `ring` | inset 1 px `rgba(0,0,0,.08)` | piece edges (Harmony uses rings, not borders) |
| `rule` | `#ecebea` | dividers |
| `ink` / `text` / `muted` | `#1b1c1f` / `#3f4146` / `#62666d` | Harmony's product greys (cooler than its marketing pages) |
| `field-edge` | `rgba(0,0,0,.24)` | input edges (stronger, so controls are identifiable) |
| `focus` | 2 px ink outline, 2 px offset | |
| `accent` | `#3b5bdb` | only as a dot, a link underline or a selection mark |
| radius | pieces 12, rows and controls 8, pills round | |
| type | Inter (titles 510, big numbers 400 at −0.02em, never bold); Geist Mono only for IDs, codes and times; tabular numbers everywhere | |
| sizes | body 14/20, labels 12/16 (sentence case, never caps), piece title 15/22, app title 22/28, big numbers 36–52 | |
| controls | buttons 32, inputs 36, rows 44 (compact 36); 44 on touch screens | |
| motion | 150–240 ms functional only; numbers change instantly; reduced-motion respected | |

**Status colours:** a dot + a word, never colour alone. Two sets will be shown at the kit checkpoint: earthy (AA-checked accents) vs Harmony-bright dots. The user picks.

**Signature detail:** every data piece ends with one plain status sentence ("17 waiting, 4 overdue. Updated 2 min ago."), the way Harmony's own product does.

## Generated apps: kit and layout rules (from the locked decisions)
- **Pieces:** table, list, detail view, number, chart, inputs/form, result, search/filter, checklist, text, timeline, card list; plus custom pieces (token-only styling).
- **Grid:**
  - 12 square-cell columns; each cell splits evenly into 4, at most twice
  - heights snap to quarter-squares and follow content (saved heights are minimums)
  - capped, centred canvas
- **Placement:**
  - Gemini gives reading order and size classes; our layout engine places them.
  - Hand placement is fixed, with no push-layout.
  - Phones stack in reading order.
- **Forms:** steps, tabs or a sectioned page. **Work queue:** a two-pane list + detail. **Sections**, alignment, spacing presets and **Tidy up** are available.
- **Every data piece ships its empty, loading and error states,** each with one line and one useful action. No templates.
- **Done means:**
  - works immediately with sample data
  - no placeholders, no buttons that do nothing
  - builds only what was asked
- **Copy:** only the text that's needed, in plain words, never cryptic; sample data is marked "Sample data".
- **Patient-detail fields** are labelled in the data shape and shown with care: no patient names in titles or toasts.

## UI judging rubric (test set)
Screenshots are scored on:
- minimal
- plain words
- few versatile pieces
- clear focus
- tidy
- on-brand
- fits the task

Points are deducted for any slop item above.
