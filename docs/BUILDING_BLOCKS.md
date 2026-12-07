# Internet building blocks

Apps have no direct network access. These asynchronous methods run through the sealed frame's private port,
its builder host, and the authenticated server. The server derives app/version/person from its frame record.

## Fetch

```js
const { status, data } = await app.fetch('api.example.com', '/v1/items', {
  query: { state: 'open' }
});
```

`app.fetch(site, path, params?)` returns `{status, data}`. `site` is one exact lower-case domain, with no scheme,
port, credentials, wildcard, or path. `path` starts with one `/`. `params` accepts `method` (GET by default;
HEAD, POST, PUT, PATCH, DELETE), string-valued `query`, and a flat JSON `body` for non-GET/HEAD requests.
JSON responses become plain data; other responses become text. HTTP error statuses are returned as data;
transport/policy failures reject with an Error carrying `{code, message}`. Show a plain unavailable message.
Never forward raw response content to the model.

Published versions need an approved site and a declared dependency in `capabilities.sites`, or a site actually
tested by the creator in that version's draft. Approval is global across apps. Only the creator can test
unapproved sites in a draft. On Publish, unapproved declared/tested sites become admin requests; publishing
still succeeds, but those reads remain blocked until approval. Admin creators use the same approval toggle.
The Connections dock badge counts distinct waiting sites and refreshes every 15 seconds while visible.

The proxy accepts HTTPS on the default port only. Every redirect is separately authorized and resolved.
All DNS answers must be public unicast; IPv4/IPv6 private, loopback, link-local, metadata, reserved,
translation/tunnel, multicast and mixed public/private answers are refused. The transport pins one resolved
address, fixes the address family, preserves TLS hostname validation, and checks the socket peer before
flushing the request and again on response. Redirects cannot carry the first site's key to a different site:
only that destination's own approved key is added. Builder cookies and app-supplied headers are never sent.
Site keys are server-only bearer credentials, omitted from registry replies; reflected literal credentials
are removed from replies. Approved sites must still be trusted to receive their configured credentials.

Limits: 64 KB request body, 1 MB response, 8 seconds total including DNS and redirects, five redirects.
Read-only sites permit only GET. Non-read requests need an approved read-and-send site, consume the
app's send quota, and obey the kill switch. Patient-holding apps must use a fixed send connection instead
of fetch writes. Old-version frames cannot write.

## Send

```js
const result = await app.send('ops_alerts', { text: 'Please review this queue' });
if (result.status === 'cancelled') return;
// result.status === 'sent'; result.id is the local message receipt
```

`app.send(connection, payload)` uses a declared name from `capabilities.connections`. The registry supplies
one approved fixed destination such as `Slack · #ops-alerts`. Apps supply neither URLs nor credentials nor
request formatting. This build uses a server-owned **local sink** for every send. It never contacts Slack
or another outside service. The panel explicitly says so and shows delivered messages (including draft
sample messages), restricted to people who may access that app; sample messages need Edit. No sink
credentials are needed. Adding a real adapter later requires engineer-reviewed server code.

Payloads follow the bridge row shape (scalars, scalar arrays, one level of scalar objects), capped at 64 KB.
The default quota is 30 sends per rolling hour per app, shared by every frame/person. Admins can set 0–10,000
per hour and pause all sends. Fetch writes also count; failed attempted fetch writes consume their slot.
Confirmed sink writes and quota reservations happen in one transaction.

Sends from any app with patient-labelled fields (including historical fields and patient company queries)
are conservatively held. This prevents renaming a patient field or embedding it in text from bypassing the
confirmation requirement. The bridge host intercepts the held result, loads the immutable server-held
content, and shows a native builder modal with the fixed destination and full payload. Only the builder's
same-origin authenticated confirmation endpoint can release it. App code receives the final sent/cancelled
result and never receives a confirmation token. The server rechecks session, frame, version, approval,
destination revision, quota and kill switch before delivering. Holds expire after ten minutes; there can
be at most five per frame. Consumed/cancelled payloads are cleared. A confirmation can deliver only once.

Errors use `{code, message}`: `bad_request`, `not_declared`, `forbidden`, `frame_dead`, `conflict`, `not_found`,
`rate_limited`, `not_available`, or the bridge's `server_error`. A cancellation is `{status:'cancelled'}`.

Outside-call audit entries contain app, site/connection, time and allowed/blocked only. They never contain
paths, query parameters, payloads, response content or credentials. Held payloads and the local message sink
are application data, separate from the content-free audit log. There is no network log screen.

## Harness integration for Claude

The protected prompt/contract files were left unchanged. The bridge is ready; the current generated piece
contract still has only collection/query sources and row-update actions. Add the following in that contract
and its kit implementation together:

1. Add this source alternative for row pieces:
   `source: {site: 'api.example.com', path: '/v1/items', params: {query: {state: 'open'}}}`.
   In the kit's source loader, call `app.fetch(source.site, source.path, source.params)` from an effect,
   check `status`, and expose `data` as rows only after validating its expected row shape. Cancel stale
   results when the source changes; show “This site is unavailable right now” on failure. Fetch once per
   source key, not on every render. Never put a key in a piece, source, prompt or app capability.
2. Add an explicit user-triggered send action:
   `{label:'Send review', send:{connection:'ops_alerts', fields:{patient_name:'patient_name', note:'note'}}}`.
   Build the payload by copying only the named row fields. Call `await app.send(action.send.connection, payload)`
   in the click handler; disable the action while waiting. Show “Sent to the local test sink” only on `sent`;
   quietly preserve the row on `cancelled`. Do not create an in-app confirmation or a `confirm` argument.
3. Derive `capabilities.sites` from site sources and `capabilities.connections` from send actions in
   `capabilitiesFor`; preserve/recompute both in `fromBuild`, `checkAll`, and edit application. The current
   harness deliberately rejects extra send capabilities until these declarative actions exist. Custom
   pieces can use the same methods when their server-stored version declares the dependencies.
4. Keep formula logic pure and synchronous: calculations consume already-loaded `ctx.rows`; formulas
   must not fetch or send, and rendering must never trigger sends. Give the model a secret-free catalogue
   of domains, access modes, approval states, connection IDs and destination labels. Ask for admin
   configuration when a connection is missing. Explain pending approval in plain words.

## Scope and validation

Deliberate stricter rules: HTTPS/default port only; hold every send from patient-holding apps rather than
relying on payload field names; refuse fetch writes in those apps so they cannot bypass the fixed-destination
confirmation. The existing CSP continues to block all outside embeds; live company write actions and files
remain separate disabled building blocks, outside this brief's fetch/send implementation.

Offline verification uses stub DNS/transports and the real Express middleware, bridge and SQLite store:

```sh
npm run typecheck
npm test -- --configLoader native --no-cache
npm run test:e2e -- --workers=1
```

The native Vitest config loader avoids writing through a shared, read-only `node_modules` symlink. Browser
coverage includes admin approval and read-only access, the real private-port held-send flow, cancellation,
one-time delivery, and the message viewer. In the current execution sandbox the browser suite cannot start
its localhost server (`listen EPERM 127.0.0.1:4521`); listing the 41 tests succeeds, but no browser assertions
have been claimed as passing.
