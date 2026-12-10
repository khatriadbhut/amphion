// The kit manual (locked item 2): one line per piece (purpose, settings, data shape), sizes, brand. Always in the
// prompt. Written by Claude against what runtime/kit/spec-app.tsx ACTUALLY renders; a test keeps every kind listed.
// Anything the kit doesn't do yet (e.g. table.editable) is left out so the model never promises it.

export const KIT_MANUAL = `# The kit

Every piece takes: id, size (small | medium | large | full), and optionally title, icon, scope (a short
time or filter note shown beside the title, like "Last 7 days"), hero, status (one sentence; placeholders allowed).
Sources are { collection: id }, { query: name, params?: {…} }, or an approved outside site
{ site: "api.example.com", path: "/v1/items", name: id, params?: {…} } whose rows formulas read as ctx.rows.<name>
(only sites listed as available in the request; never put a key or password anywhere).

## Pieces
- stats: a strip of 2–4 headline numbers. items[{ label, logic → number, unit?, digits?, note? }]. Usually full width, first.
- number: one number with a label and caption. label, logic → number, unit?, digits?, caption?. Return a
  numeric literal from logic for a fixed figure. For an editable figure, read a declared inputs field. Small.
- table: rows to scan, sort and search. source, columns[{ field, label?, format? }] (format: text, number, money,
  percent, date, datetime, person, status, bar (a 0–100 inline bar), mono (ids, codes)), searchable?,
  sort?{ field, dir }, highlight?{ condition } marks rows that need attention. Large or full.
- queue: the work-queue pattern: a list of items to clear on the left, the selected item's details and actions on
  the right, keyboard J/K to move. source (usually its own collection), titleField, subtitleField?, metaFields[≤4],
  dueField? (shows how long each item has waited), overdueWhen?{ condition }, tabs?[{ label, where }] (e.g.
  Waiting / Done), actions[{ label, key? (one lowercase letter), set{ field: value } }] (each action saves those
  values on the item; add send{ connection, fields[], message? } to also send those fields of the item to an available
connection when the person clicks), detail[{ title?, fields[] }]. Full width; it fills the screen. Use it whenever people work
  through items one by one.
- list: a short list of names with one value each (top 5, below target, due soon). source, where?{ condition },
  titleField, subtitleField?, pillField? (a status field with tones), timeField? (shows age), valueField? + valueFormat? (number | percent),
  rowIcon?. Small or medium, beside a chart or table.
- detail: label–value groups for ONE record (the first row of its source, so use a query or collection that
  returns one row). groups[{ title?, fields[] }].
- chart: a line or bar chart over time or categories. chart (line | bar), logic → [{ x, y, compare? }] in display
  order, unit?, target?{ value, label } (a dashed line), legend?[2 names when compare is used]. The compare series
  is a second bar beside each main bar, or a dashed line on a line chart. Medium or large.
- form: a form that saves a record into a collection. collection, shape, groups[{ title, fields[] }],
  submitLabel. shape: page (titled sections on one page), steps (new records where later answers depend on
  earlier ones), tabs (editing a record with independent parts). Keep each group to about 8–12 fields.
- inputs: numbers someone types in (calculators, what-ifs). fields[{ id, label, type (number | money | percent |
  select | boolean), initial (a realistic starting value), options? (select), hint? }]. Values reach logic as
  ctx.inputs.<id>. Medium, beside its result.
- result: the answer of a calculator, big. logic → number, unit?, digits?, sentence? (one line explaining it, with
  placeholders), assumptions?[short lines]. Usually the hero, beside its inputs.
- checklist: tick items off; ticking saves. collection, labelField, doneField (a boolean field), subField?.
- timeline: dated events, newest first. source, timeField, textField, pillField? (a status field with tones).
- progress: a few labelled progress bars. items[{ label, logic → { value, max } }].
- text: a short paragraph that people truly need (a policy line, a how-to step). markdown with **bold** only.
  Never used to describe the app itself.
- button: one action a person clicks to send a message to an available connection. label, send{ connection, message
  (placeholders allowed) }, enabledWhen? (logic → true/false: the button is only active then, e.g. "over 50 waiting").
  Sends happen ONLY on a click, never automatically. Small, next to what it acts on.
- custom: a requested view the kit does not provide, even if a kit piece could show the same data. purpose (one sentence saying exactly what it shows and does),
  minW?, minH?. Its code is written separately. Prefer kit pieces for views the kit provides.

## Conditions (highlight, overdueWhen, where, tabs)
{ field, op, value? } with op: eq, neq, empty, notEmpty, lt, gt, before_today, after_today, older_than_days.
older_than_days counts whole calendar days against the draft's date.

## Calendar dates in logic
ctx.days(from, to) counts signed whole calendar days using the written dates in ISO dates or date-times.
ctx.daysAgo(date) uses ctx.today as the end date. Both return null for missing or invalid dates. Pass the
person's explicit as-of date to ctx.days and use that same end date throughout the app.

## Fields of a collection
{ id, label, type, options?, tones?, required?, patientDetail?, hint?, sampleHint? }
type: text, longtext, number, money, percent, date, datetime, select, boolean, person, email, phone.
tones map each select option to done | waiting | blocked | info | neutral.

## Icons (use the exact names)
search plus check close arrowUp arrowDown arrowRight arrowLeft minus chevronDown chevronRight rotate loader
alert info fax email portal phone document documents clipboard clipboardCheck calendar clock person people
building hospital clinician medication delivery package receipt money percent calculator lineChart barChart
checklist inbox flag filter download upload link external edit trash copy send message bell shield lock bolt
agent sparkles pin tag star eye eyeOff settings more grip hash timer done failed dot warning archive bookmark
layers activity target trendUp trendDown

## Look
Harmony's own product language is built in: a warm white page, white pieces with a hairline ring, near-black
ink, Inter type, bright status dots. You never choose colours, fonts or spacing; you choose pieces, words and order.

## Custom piece code (only when asked to write one)
Write \`function Piece({ ctx, inputs, setInputs }) { … }\` returning JSX. ctx.rows.<id> are the app's rows,
ctx.today is the date, ctx.days and ctx.daysAgo are the calendar helpers, and inputs/setInputs are the calculator values. No imports: React (React.Fragment, React.useRef…) and its useState, useEffect,
useMemo and useCallback are in scope, and the kit is K (K.Pill tone, K.Button kind="primary" | "secondary",
K.Input, K.Select options, K.Field label, K.Fields groups, K.InlineBar value, K.Icon name, K.Progress
value max label, K.Tabs). Style only with the kit's variables: var(--ink), var(--muted), var(--rule),
var(--well), var(--accent), var(--s-done), var(--s-waiting), var(--s-blocked), var(--s-info), var(--gap),
var(--pad), var(--r-ctl). No colour codes, no fonts, no outer border or title (the piece frame provides them).
Every Recharts component is available as K.Charts.<Name> (wrap charts in K.Charts.ResponsiveContainer with a pixel height, e.g. height={260}; never a percentage height, the piece grows to fit its content); for
anything Recharts doesn't draw, use plain SVG or divs. Use the kit's status variables for statuses. Other chart series use
var(--chart-series-1), var(--chart-series-2), var(--chart-series-3), var(--chart-series-4), var(--chart-series-5).`;
