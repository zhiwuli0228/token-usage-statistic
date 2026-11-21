# Change: Self-contained panel page for external embedding

Date: 2026-11-22
Status: implemented

## 1. Summary

Add `GET /token-usage-statistic/panel`, which serves one standalone HTML
document (`PANEL_HTML` in `src/host/panel.ts`). The page is self-contained —
inline CSS, inline JS, no CDN or external asset — so an external dashboard such
as PluginHub can iframe it without loading the DSH Client bundle. It fetches the
plugin's own JSON routes with absolute paths, shows six metric cards, estimated
cost, per-provider and per-day tables, the range label, a manual refresh button,
a visible error bar, and a 15-second auto-refresh. The package version moves to
`1.1.0` (new feature, minor) at the user's explicit request.

## 2. Problem

The only UI was `src/client/panel.ts`, a React component mounted inside DSH. An
external dashboard can iframe a URL but cannot mount that component, and it has
no access to the Client module loader. The JSON API alone cannot be rendered by
a non-DSH page without duplicating presentation code. The missing piece was a
route that returns a complete HTML document.

## 3. Approach

- Keep the document as a single exported `PANEL_HTML` string in a new Host
  module, `src/host/panel.ts`. No build-time variable, template engine, runtime
  dependency, or static-asset route is needed.
- Reuse the existing exact-route, loopback-only, GET/HEAD-only, `no-store`
  handler. `createHttpHandler` gains one `case ROUTES.panel` and one
  `sendHtml()` helper that mirrors `sendJson()` / `sendDownload()` and writes
  `content-length`.
- The page fetches same-origin absolute paths
  (`/token-usage-statistic/api/summary?days=7` and
  `/token-usage-statistic/api/daily?days=7`), so it works inside an iframe
  regardless of the embedding page's origin.
- Build table rows with `innerHTML` only after every interpolated value passes
  `esc()`. Scalar fields are written with `textContent`, which never parses
  HTML. Fetch failures are rendered in a red `role="alert"` bar with the HTTP
  status or error message; cost with `amount === null` renders as `未定价`.

Rejected alternatives:

- A relative-URL page: wrong when the iframe is embedded from another origin.
- Reading `client.js` / React from the Host: the external page has no DSH shell
  and this would couple the Host to Client internals.
- A separate static server or route prefix: violates the exact-route and
  no-new-infrastructure constraints.

## 4. Affected Modules

- host: new `src/host/panel.ts`; `src/host/api.ts` (route entry, `sendHtml`, one
  switch case)
- client: none (the DSH React panel is untouched)
- docs: `README.md`, `AGENTS.md` route list, `docs/01-architecture/design.md`,
  `architecture-overview.md`, `module-boundaries.md`, `current-state.md`,
  this record
- build/release: `package.json` version `1.0.2` → `1.1.0`; `index.js` rebuilt.
  `client.js` is unchanged. No dependencies added.

## 5. Contracts

- ledger: none
- HTTP route: new exact route `/token-usage-statistic/panel`; GET/HEAD only,
  loopback-only, `cache-control: no-store`, `content-type: text/html;
  charset=utf-8`, correct `content-length`; HEAD sends no body. Existing routes
  are unchanged.
- UI state / cache: none (the embed page holds no persistent client state)
- export format: none
- privacy: the page renders only the same normalized fields already exposed by
  `api/summary` and `api/daily`; no credential, prompt, reply, path, or raw
  provider payload is added.

## 6. Verification

- [x] `npm run typecheck` — passed, no diagnostics
- [x] `npm run test` — 137 tests across 16 files passed (two new panel tests)
- [x] `npm run build` — `index.js` 98.5 kb, `client.js` 65.0 kb
- [x] `npm run test:bundle` — `client bundle smoke OK`
- [x] `npm run check` — typecheck + build + test + bundle smoke all passed
- [x] `node tools/check-contract.mjs` — `packaging contract ok for
  token-usage-statistic@1.1.0`
- [x] Inline script parse check via esbuild: `PANEL_HTML` is 11,446 chars /
  11,801 UTF-8 bytes; `<script>` compiles with `new Function`, and the document
  contains the title and both absolute API paths.
- [x] Fake-DOM render smoke: `1,234,567` grouping, `range` label, provider and
  daily rows, `deepseek<b>` rendered as `deepseek&lt;b&gt;`, `amount: null` as
  `未定价`, and a daily `HTTP 503` surfaced in the red error bar.

Manual UI checklist: the embed page is a new page, not the DSH panel. Its
structure was checked through the API test and the parse check above; a live
iframe pick-up requires restarting the Host (Desktop) or reloading the page and
is left to the user's environment.

## 7. Risks and Rollback

- The Host bundle grows by the page string (~11 KB), a one-time size cost with
  no runtime dependency.
- A remote embedding site still cannot read the page: the HTTP handler rejects
  non-loopback peers with 403. Embedding works when the dashboard and the DSH
  Web server share the machine, which is the documented deployment.
- If a host sets `X-Frame-Options` / CSP `frame-ancestors`, the iframe may be
  blocked at the carrier layer; that policy belongs to DSH, not this plugin.
- Rollback: revert the `panel.ts` file, the route entry, the switch case, the
  version, and the docs; rebuild `index.js`. No data migration is involved.

## 8. Follow-ups

- Configurable range/refresh query parameters for the embed page.
- Optional theming hook for the embedding dashboard.
- Document iframe behavior in the installation guide after the next release.

## 9. Release

This record does not authorize a release. Wait for explicit user instruction.
