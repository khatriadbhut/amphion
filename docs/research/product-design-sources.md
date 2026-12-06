# Product design sources: what each gave us (2026-12-06)

Summaries of pages read by research readers. Claude's judgement on what to use is in `kit-patterns.md`.

## AI / agentic app patterns
- **Shape of AI** (shapeof.ai, CC BY-NC-SA, so paraphrase only). Pattern families: wayfinders, inputs, tuners, governors, trust builders, identifiers. Most relevant to us:
  - **Footprints:** each generation keeps its prompt and settings, and clicking a past one reloads it. → Our versions ring + history sheet: each version shows the request that made it.
  - **Variations:** never overwrite the original without asking; keep follow-up actions on the variant. → "Publish" never happens silently; restore points the draft only.
  - **Action plan / draft mode / verification:** show the plan before a multi-step build; check before acting on real data. → Our start questions; drafts use sample data; sensitive sends are confirmed.
  - **Inline action / inpainting:** change only the selected part. → Our structured edits; later "point at a piece and ask".
  - **Suggestions / templates / initial CTA:** don't leave a blank prompt box. → Starter suggestions under the bar (from the test-set requests, not templates).
- **Linear's UI redesign** (linear.app/now/how-we-redesigned-the-linear-ui):
  - less chrome noise in sidebars, tabs and headers
  - accent colour limited
  - text darkened in light mode for contrast
  - the theme reduced to three variables (base, accent, contrast)
- **Vercel v0 / design-system prototyping** (vercel.com/blog/ai-powered-prototyping-with-design-systems):
  - ground generation in a token-based component registry so output matches the house style
  - a direct-edit design mode that doesn't spend a generation

  → This matches our kit-plus-generator design, and our "fix a number myself" path.
- **Not verified from public pages:** Google PAIR returned an empty page; chat/preview/version layouts in Mobbin and Page Flows are behind sign-in. Claude studies real AI tools directly instead (see `kit-patterns.md`).

## Product design galleries
| Site | Use for us | Access |
|---|---|---|
| Mobbin | real shipped screens and flows | limited without sign-in |
| Nicelydone | 233k SaaS screens; "Empty state" and "AI" tags | sign-up to search |
| SaaSFrame | category guides explaining the *decision* behind dashboards, tables and empty states | categories open |
| Component Gallery | 60 components × 95 design systems (73 table, 16 empty-state, 30 skeleton examples) | open |
| UI Patterns | short written patterns (table filter, sort by column) | open |
| Page Flows | recorded flows (mostly mobile) | trial |
| Awwwards, Siteinspire | marketing polish, not app screens | open |
| Collect UI, Godly, Land-book, Lapa Ninja, Saaspo, Refero, Screenlane | blocked, redirected or not rendered for readers | n/a |
| Dribbble | concept shots; studied visually by Claude with a slop filter | headless screenshots |

**Patterns that recur in well-made SaaS (SaaSFrame guides, Component Gallery):**
- **Dashboards:**
  - lead with the decision the page supports
  - show the scope (period, filters) beside the numbers; mismatched periods break trust
  - pair a summary with an exception list linking to records
- **Tables:**
  - status separate from health
  - active sort and filter shown as visible criteria
  - bulk actions state their scope (visible rows vs all matches)
  - a row click opens the detail; checkboxes and menus never navigate
  - a list replaces a table when identity matters more than comparison
- **Empty states, five different kinds:** new, no match for filters, no permission, data unavailable, queue done.
  - Each gets its own line and one action; toolbars stay in place.
  - A real zero is shown as zero; sample data is labelled.
  - Never show "empty" while loading.
- **AI tools:** a prompt field on the home surface (e.g. Lightdash) is the clearest shipped pattern.

## Component and block libraries
| Library | Character | Verdict |
|---|---|---|
| shadcn/ui blocks | neutral, hairline header separators, muted page behind panels | **borrow:** dashboard order (stats → one chart → table); hairline headers |
| Tremor + Tremor Blocks (open) | Recharts + Radix; `tabular-nums` values; KPI cards, filter bar, table actions, pagination, empty states as separate blocks | **borrow:** chart and KPI patterns, tooltip recipe, separable blocks |
| Radix Themes | theme props: `radius`, `scaling`, `grayColor` ("sand" = warm grey) | **borrow:** the warm-grey token idea |
| Tailwind Catalyst (paid) | restrained, Inter with `cv11`, icons 16 px in buttons, 20 px in nav | **borrow (ideas only):** Inter features, icon sizing |
| coss ui (ex-Origin UI, Cal.com) | plain; Empty, Meter, Segmented control, Skeleton | **borrow:** the component checklist |
| Untitled UI | big catalogue: Filters, Metrics, Empty states | checklist only; its purple/indigo defaults are slop-adjacent |
| Magic UI, Aceternity | effects are the product (beams, aurora, shimmer) | **avoid** in apps |
| 21st.dev | community registry, mixed quality | item by item only |

## 2D graphic design and type
- **Butterick's Practical Typography** (practicaltypography.com, the strongest rules source):
  - prose lines of 45–90 characters
  - leading 120–145% of the size
  - **tabular lining figures in every numeric column**, right- or decimal-aligned, one precision per column, commas in aligned columns
  - small emphasis steps, never huge jumps
  - remove needless colours, borders and thick rules
- **Fonts In Use** (Inter: 153 uses). Inter ships optical sizes and Inter Tight. Geist Mono pairs with Inter in real use (Pitched Fuel).
- **Are.na** (set entirely in a custom face): one distinctive typographic detail makes a tool feel authored.
- **Brand New and It's Nice That:** useful for judging restraint, little direct UI guidance. Savee and Cosmos are personal boards. Typewolf refused the connection.
- **Craft details to carry into the kit:**
  - tabular figures with fixed precision
  - Geist Mono only for identifiers, codes and timestamps (it signals "this is an ID")
  - hairlines only where they separate meaning
  - prose held to 2–3 alphabets wide, including empty states
  - optical-size Inter for large numbers
