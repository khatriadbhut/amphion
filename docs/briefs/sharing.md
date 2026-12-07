# Brief: team sharing + prospect links (Codex)
Locked decisions (docs/DECISIONS.md): "Roles and permissions", "Sales prospect links", "Patient-detail fields",
the owner's-credentials rule (server/company/access.ts `mayRunQuery`). Build exactly these; deviations → say why.
The builder look is Obsidian (client/builder/*); match the existing panels' style; plain words; no new colours.

## Team sharing (Share › Team)
- Groups come from the directory (seeded people/groups, server/auth/people.ts). Per app two levels, set PER GROUP:
  Use (open + enter data) and Edit (design, versions, code). The creator always has Edit.
- The panel lists groups with a Use / Edit / none control each, and "What this app shows": its collections and company
  queries in plain words, patient-detail ones marked. A query the admin marked "can't be shared outside these groups"
  blocks giving Use to other groups, with the reason shown. Every share change is logged (audit_log), no content.
- Server: `PUT /api/apps/:id/access {use[], edit[]}` (Edit only; Origin-guarded); enforce the not-shareable rule.
## Prospect links (Share › Prospect link)
- One link per prospect: prospect name, a preview of what they'll see (the PUBLISHED version), and the app's data
  sources as checkboxes — NOTHING ticked by default; admin-locked and patient-detail sources can't be ticked (disabled,
  with the reason). Unticked data never leaves: the server snapshots ONLY ticked sources at creation (frozen copy).
- Link = unguessable token; opens without login on the apps host as a sealed frame (same sandbox/CSP/bridge). Its
  bridge: queries/collections return the frozen rows; every write refused; inputs (calculators) work locally.
- Expiry: default 30 days, set by the rep; revoke anytime; every opening logged; the panel shows "Opened 3 times, last
  2 h ago" per link. One line in the panel: "People can still take screenshots."
- Server: create/list/revoke routes (Edit only), `GET /p/:token` page on the apps host, migration for prospect links +
  snapshots + opens.
## Tests
Unit/integration: not-shareable enforcement; nothing ticked by default; patient-detail can't be included; snapshot
holds only ticked sources; writes refused; expiry and revoke stop the link; openings logged. Playwright: share to a
group; create a link with one source ticked, open it signed out, see frozen rows, revoke → closed.
Done = tsc clean, vitest + playwright (--workers=1) green, final message lists files and any deviation. No commit,
no network, no .env.
