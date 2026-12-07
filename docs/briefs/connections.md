# Brief: connections and internet access (Codex)
Locked decisions (docs/DECISIONS.md): "Internet access (LOCKED)", harness "Item 3, building blocks" incl. "After Astra
review 10", "Leftovers". Build exactly these; deviations → say why. Builder look: Obsidian panels, plain words.

## Admin registry (Connections panel; admins only edit, others read)
- Sites: domain, read-only or read-and-send, optional secret key (stored server-side, never sent to apps), approved
  toggle. Approval is once per site and works for every app. Send connections: a FIXED destination with a plain name
  ("Slack · #ops-alerts"); the server adds credentials and request format. For this build, sends go to a local sink we
  host (records messages; viewable in the panel) — say so in the panel.
- Kill switch (stops all sends) and per-app send quotas (e.g. 30/hour).
## Bridge building blocks
- `app.fetch(site, path, params)`: through the builder's proxy only. Published apps: approved sites only. Drafts: any
  site, for the creator's own testing (locked). Block private/loopback/link-local ranges, cloud metadata, DNS tricks
  (resolve once, connect to the resolved IP, re-check), and re-check every redirect. Read-only sites: GET only. Size
  and time caps. One log line per outside call (app, site, time, allowed/blocked), no content.
- `app.send(connection, payload)`: approved connections only; quota + kill switch enforced; **server-enforced
  confirmation** when the payload contains patient-labelled fields: the send is held, the BUILDER (not the app) shows
  destination + content and the person confirms; only then the server sends. Errors use the standard `{code, message}`.
- At Publish: unapproved sites used by the app become requests to the admin (dock badge on Connections); an admin
  creator approves with the toggle directly.
## Contract/prompt (Claude's files): do NOT edit server/harness/{prompts.ts,contract.ts,text/*}. In your final
message, propose exactly how pieces/logic should use fetch/send so Claude can add it.
## Tests
SSRF table (private IPs, localhost, 169.254.169.254, redirects to internal, DNS rebinding via a stub resolver);
read-only blocks POST; draft vs published rules; quota; kill switch; patient-labelled send held until confirmed;
logs carry no content. Playwright: admin approves a site; a held send shows the confirmation in the builder.
Done = tsc clean, vitest + playwright (--workers=1) green, final message lists files and deviations. No commit, no
network beyond localhost, no .env.
