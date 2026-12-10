# Current State

This file is the **project continuity snapshot**. Update it after every completed change.

## Current Phase

The plugin is usable and published. `1.3.0` is the latest npm release (2026-12-10), adding per-source balance-query switches and a visual config page on the plugin detail page.

## Published in 1.0.2

- [x] Host/Client TypeScript rewrite with esbuild bundles
- [x] Usage sampling from `assistant/message`, `assistant/chunk`, `compaction/summary`
- [x] `turn:step` replacement (chunk → message) without double counting
- [x] Fork-aware backfill from `sessionPersistence` with `inheritedEventCount`
- [x] JSONL ledger as replayable source of truth
- [x] Event-time pricing, DeepSeek peak/off-peak schedule, model aliases
- [x] Fail-closed cost rendering for unpriced calls
- [x] Provider account discovery and normalized balances
- [x] Generic JSON Pointer account monitors
- [x] Daily/monthly budgets with warn/exceeded states
- [x] Daily CSV, sessions CSV, versioned JSON exports
- [x] Usage / Accounts / Export tabs
- [x] Daily usage chart with clickable day details
- [x] Session and workspace names in session tables
- [x] README screenshots and installation guide
- [x] GitHub Actions CI and release workflow
- [x] npm trusted publishing

## Published in 1.1.0

- [x] Default range is today, not 30 days
- [x] Progressive hydration: today → 7 days → 30 days → all
- [x] Background preload of 7-day and 30-day windows after the panel opens
- [x] Reuse the widest cached window when widening the range
- [x] Non-blocking session-title refresh (30s TTL, in-flight dedupe)
- [x] Fixed daily chart date-label clipping
- [x] Metric picker moved next to the chart with a live "current metric / total" line
- [x] Desktop manual CLI installation documented for every install method (npm, GitHub source, local directory, manual patch): `dsh plugin --profile desktop` works with Desktop's bundled `dsh` and with npm `@deepseek-ai/dsh` <= 0.1.3; npm `>= 0.1.5-alpha.1` rejects the desktop profile
- [x] Offline local install documented for both profiles: `plugin --profile desktop|web add <folder-or-tgz> --offline` needs no registry; a plain install uses the committed build output, no `npm install` required
- [x] `npm run plugin:install -- desktop|web` wrapper: locates Desktop's bundled `dsh`, refuses while the app is running (unless `--force`), links this checkout by default, and supports `--npm`, `--offline`, `--dry-run`, `--remove`, `--home`, and `--cli`
- [x] Project docs hub initialized (`00-project` → `99-archive`)
- [x] Project-level agent rules initialized (`AGENTS.md`)
- [x] Single-file change records replace the four-file proposal/spec/tasks process (`docs/03-changes/`)
- [x] `engines.dsh` declared: `>=0.2.1-rc.5 <0.3.0-0 || >=0.2.2-0 <0.3.0-0` (DSH 0.2.x only; 0.1.x and future 0.3.x refuse to install/activate) — verified by semver against `0.2.1-rc.5` and live on a `0.2.2-rc.1` web host (tarball install → activation registered → panel + summary API 200)
- [x] Dev dependencies refreshed: vitest `5.0.5` → `5.1.0` (the only outdated dev dep)
- [x] Installer hardening: app-running check is bounded to 5 s; `--force` skips the check entirely; desktop dry-run tests pass `--force`
- [x] Self-contained `/token-usage-statistic/panel` HTML page for external iframe embedding: inline CSS/JS, six metric cards, cost section, provider and daily tables, range label, manual refresh, visible HTTP/error bar, fixed 15-second auto-refresh, and `esc()` on every HTML interpolation

## Published in 1.2.0

- [x] Local snapshot cache with a 30-minute TTL; no fetch at client activation — the first request happens when the panel opens
- [x] Lazy adaptive polling: panel requests start only when opened, pause while hidden/unfocused, resume with an immediate refresh on return, and back off exponentially after failures (summary/daily cap 5 min)
- [x] Account balance polling is switchable (`accounts.enabled`, default on) and frequency-configurable (`accounts.refreshMs`); a failed refresh cycle doubles the next wait (cap 30 min) instead of hammering the endpoint
- [x] Crash hardening: every background Host task is rejection-guarded and HTTP response writes tolerate a closed peer, so a failing upstream API can no longer take down the Host
- [x] `/panel` page auto-refresh made lazy: pauses while the page is hidden and backs off after failures

## Published in 1.3.0

- [x] Per-source balance-query switches, every source on by default: `accounts.sources` (desktop account / official API / llm-pi-ai providers / custom monitors), `accounts.providers` (per provider id), and `accounts.monitors[].enabled`; a disabled source is neither queried nor shown (cached rows included)
- [x] The plugin exports a `Config` schema (`@deepseek-ai/schemastery`, bundled into `index.js` as a devDependency)
- [x] Visual config page on the plugin detail page: the client registers into the `plugins.bundle.config` slot (`dsh-client-ui-plugin-manager`) and renders switches for the master toggle, the four source classes, and per-provider ids. The `accounts` config subtree is `.volatile()`, so edits go through the official `configForms` / `settings.update` path: the row config is written to the profile patch (`cordis.patch.yml`) and applied in place, the host re-reads it via `Symbol.for('cosmokit.volatile.write')` and `registry.reconfigure` on `settings/document-updated`, and a disabled source stops being queried immediately (no plugin restart). See `docs/03-changes/20261209-visual-source-switches.md`.

## Tests and Verification

- `vitest` 5.1.0: 169 tests across 17 files
- `npm run typecheck`
- `npm run build`
- `npm run test:bundle` (fake-shell bundle smoke)
- `node tools/check-contract.mjs`
- Live host: `Config.listConfigs` reports `status: schema` with the `accounts.sources` / `accounts.providers` fields
- Live web UI (DSH Web 0.2.3-alpha.2): plugin detail page renders the config switches; toggling writes the profile patch and the host stops querying the disabled source (verified via `/token-usage-statistic/api/accounts`)

## Current Constraints

- No release without explicit user instruction.
- No credentials in responses, caches, exports, logs, or docs.
- Exact loopback HTTP routes only.
- No unbounded history scans on the request path.
- Client bundle must not import React or use JSX.
- The JSONL ledger is durable truth; folds and caches are rebuildable.

## Known Gaps

- Subscription schemes are generic JSON Pointer mappings; no built-in Qwen/Kimi/MiniMax scheme yet.
- Ledger has no rotation or retention policy.
- No budget notification or webhook.
- Chart and panel visual polish is still in progress.
- Official plugin catalog PR is open and waiting for the repository-age gate.
- The running DSH Desktop must be restarted for Host changes to take effect.
- npm page still shows the README from the last published version until the next release.

## Next Recommended Work

1. Add more built-in subscription schemes.
2. Add ledger rotation / retention.
3. Add budget threshold notifications.
4. Improve chart interactions (heatmap, model filter).
5. Add incremental/paginated APIs if local history grows large.
