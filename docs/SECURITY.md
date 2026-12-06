# How Amphion shows apps safely

Brief, must 2: *"the generated app can't read the builder's data, cookies or other pages."*

## The layers

| Layer | What it does |
|---|---|
| **Two addresses** | The builder lives on `localhost`, apps on `127.0.0.1`: different origins, and the builder's cookies (host-only) are never sent to app pages. Each server answers only its own host name. |
| **Sandboxed iframe** | `allow-scripts allow-forms allow-modals`. No `allow-same-origin`, so the app runs with an **opaque origin**: no cookies, no storage, no access to the builder page or other apps. No popups, no downloads, no top-level navigation; links and files go through the builder (`app.open`, `app.download`). |
| **The same sandbox, again, from the server** | The frame page carries a CSP with `sandbox`, so even opening a frame address directly gives an isolated page. |
| **CSP** | `connect-src 'none'` (no fetch, XHR, WebSocket or beacon). Scripts only from `/runtime/` and `/bundle/` (no inline, eval or outside scripts); images and fonts only from `/assets/`. `frame-src 'none'`, `form-action 'none'`, `frame-ancestors` = the builder only. DNS prefetch is off. |
| **One app per page** | The builder never shows two different apps' frames at once, so apps can't pass data to each other. |
| **Private bridge channel** | The in-frame runtime hands the builder a private `MessagePort` in one "hello" **before any app code runs**. The builder binds the first hello only; everything after travels over that port. |
| **Builder checks** | Exact message shapes, no replayed ids, at most 16 calls in flight, throttled link prompts and reports. |
| **Server checks** | Each call names a frame id the app never sees. The server derives person, app, version and mode from it, **rechecks access on every call**, allows only what the version declared, validates arguments, rate-limits, caps sizes, and rejects stale writes. |
| **Company data** | Named, read-only queries only, never SQL from an app. Apps show data with the **creator's** access; patient-detail queries can't be shared outside the teams that work with referrals. Drafts read a separate sample copy. |
| **Links** | Apps can't open windows. `app.open(url)` asks the builder, which opens approved sites directly and shows any other address to the person first. |

## Proven by

- `tests/e2e/sealed.spec.ts`, in a real browser (Chromium):
  - a normal app works
  - an **attack app tries 43 ways out with a second app open beside it**, and every attempt fails the expected way while recording probes see no request reach the builder
  - a frame belongs to one person and one sign-in
  - losing access or signing out stops the bridge at once
  - rows stay with their app
  - patient details follow the creator's-access rule
  - writes without the builder's Origin are refused
- `tests/foundations.test.ts`: cookies, host checks, cross-site writes, immutable versions.
- **Independent checks by Codex (66, written from the requirement only): 53 pass.** The other 13 are judged in `docs/DECISIONS.md`: 6 are the stated limit; the rest are test artifacts or assumptions that no longer apply.

## Known limits (stated, not hidden)

1. **A frame can navigate itself** (accepted by the user as a known limit for an internal tool on Harmony's network; custom pieces stay flexible). This covers a link click, a download link, a meta refresh or a `location` change. No sandbox flag or CSP rule in today's browsers prevents it, so an app could put data it can see into an address and load it.
   - The builder shuts the bridge the moment a second page loads, and the replacement page never gets the private channel.
   - A navigation answered with "204 No Content" loads nothing and **can't be seen from outside**.
   - Generated code is checked before it runs (step 3), but checks over arbitrary JavaScript can be obfuscated around. So this remains a residual for custom code, bounded by what that person could already see in the app.
2. **DNS lookups** can't be observed by our tests. Prefetching is switched off; a deliberate lookup trick isn't proven closed.
3. **This shows a HIPAA-minded architecture, not HIPAA compliance.** Real deployments also need SSO, a BAA-covered model provider, encryption at rest, retention rules and audits.
