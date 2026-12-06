# Change: Failure backoff and lazy polling for usage/balance queries

Date: 2026-12-06
Status: implemented
Released: 1.2.0 (2026-12-07) — npm + GitHub release v1.2.0

## 1. Summary

The usage-statistics plugin used to poll its own API on a fixed schedule and
refresh account balances every 10 minutes regardless of whether anyone was
looking. When an upstream API (or the Host route itself) failed, the fixed
polling kept hammering it, and a failing provider balance endpoint was queried
again every 10 minutes forever. This change makes every refresh lazy and
self-limiting:

- Nothing is fetched until the panel is opened; polling pauses while the page
  is hidden or unfocused and resumes with an immediate refresh on return.
- Consecutive failures back off exponentially (summary/daily: base 15 s,
  cap 5 min; account cycles: base `accounts.refreshMs`, cap 30 min), and any
  success resets the streak.
- Account balance background refresh is now switchable (`accounts.enabled`,
  default `true`) and frequency-configurable (`accounts.refreshMs`). Manual
  "刷新账户" / `?refresh=1` still forces one refresh even while disabled.
- Crash hardening: every fire-and-forget Host task is rejection-guarded and
  HTTP responses tolerate a closed peer, so a failing interface cannot take
  down the Host process.

## 2. Problem

Reported by the user (verbatim): 使用量统计的插件存在一点问题：接口返回异常的
时候，会因为我们持续调用，导致接口持续异常，导致服务崩溃。

Two failure modes combined:

1. **Fixed-rate hammering.** `useSummary`/`useDaily` polled every 15 s and the
   Accounts tab polled every 60 s regardless of failures or visibility; the
   standalone `/panel` page used `setInterval(refresh, 15000)`; the account
   registry used `setInterval(..., 600000)` with no failure awareness. A
   failing interface is retried at the same rate forever, keeping it down and
   increasing load exactly when the upstream is sick.
2. **Process-terminating unhandled rejections.** Host background tasks
   (`ledger` append/flush, activation receipt, session names, account refresh,
   backfill) were fire-and-forget. With Node's default
   `--unhandled-rejections=throw`, any rejection inside one of those promises
   terminates the Host process — the "服务崩溃" symptom. The HTTP handler also
   wrote responses without guarding a peer that aborted mid-response.

The user's clarification requested: no query before the panel is opened; a
query on open; lazy refresh while the user is away; the balance query gets an
on/off switch and a configurable refresh frequency.

## 3. Approach

### Client (DSH React panel)

- Removed `prefetchToday()`: no request happens at client activation. The
  first request fires when the panel opens (existing mount load) and
  `prefetchRanges()` still preloads 7/30-day windows after opening.
- New shared `usePoller(baseMs, onTick, failuresRef)` hook replaces the
  `setInterval` effects: a `setTimeout` chain that skips ticks while
  `isPageActive()` is false (`visibilityState === 'hidden'`, or the DSH window
  lacks focus), runs one immediate tick on `visibilitychange`/`focus` wake, and
  schedules the next tick with `pollDelay(baseMs, failures)` (base, doubled per
  consecutive failure, capped at 5 min). `onTick` and `failuresRef` are stable
  (`useCallback`/`useRef`), so the timer is not reset per render.
- `useSummary`/`useDaily` count failures in their load loop (success → 0,
  failure → +1; aborts and unmount leave the streak unchanged). Summary still
  uses the Host `refreshMs` (default 15 s); daily uses 15 s.
- `useAccounts` polls with `max(60000, data.refreshMs)` (default 10 min) and
  the timer tick is **non-forcing** (`?refresh=1` only on the manual button),
  so background re-reads never trigger upstream balance queries.

### Standalone `/panel` page (`src/host/panel.ts`)

Replaced `window.setInterval(refresh, REFRESH_MS)` with the same lazy chain:
`visible()` checks only `visibilityState` (not focus, so a visible iframe keeps
refreshing), `pollDelay()` doubles per failure up to 5 min, and
`visibilitychange`/`focus` wake immediately refresh. Footer text now says the
page pauses while hidden.

### Account registry (`src/host/accounts/registry.ts`)

- `AccountsConfig` gains required `enabled: boolean`; `start()` is a no-op when
  disabled (returns a no-op disposer), while `refresh()` stays callable so
  manual `?refresh=1` works.
- The fixed `setInterval` is replaced with a `setTimeout` chain:
  `schedule(delay) → runCycle() → refresh() → schedule(nextCycleDelay(base,
  failures))`. First cycle 1.5 s after start, then `accounts.refreshMs`.
- `nextCycleDelay()` (exported, unit-tested): base on success, doubled per
  failure up to 30 min or the base when the base is already larger.
- `refresh()` never rejects: discovery, per-account queries, and persist are
  wrapped; failures are counted and logged, never thrown.

### Crash hardening

- `src/host/api.ts`: `writeResponse()` wraps `writeHead`/`end` in try/catch and
  returns early when `writableEnded || destroyed`; `sendJson`/`sendDownload`/
  `sendHtml` use it and omit the body for HEAD. The handler remains async and
  never rejects by construction.
- `src/host/index.ts`: new `settle(label, task)` guard applied to every
  fire-and-forget task (`ledger` append/flush, activation receipt, session
  names, account cache, account refresh, backfill). Rejections are logged via
  `warn` instead of terminating the process.

Rejected alternatives:

- Keep `setInterval` and only skip hidden ticks: still hammers a failing API at
  a fixed rate and cannot react to focus changes.
- Fixed backoff with `setInterval`: interval re-arming (setTimeout chain) is
  simpler and avoids overlapping cycles.
- Exposing `enabled` in the AccountsPayload wire contract: rejected to keep the
  API contract stable; a disabled registry simply serves the cached snapshot.

## 4. Affected Modules

- host: `src/host/accounts/registry.ts` (enabled switch, backoff, never-reject,
  timer chain), `src/host/config.ts` (`accounts.enabled` normalization),
  `src/host/api.ts` (safe response writes), `src/host/index.ts` (settle
  guards), `src/host/panel.ts` (lazy auto-refresh)
- client: `src/client/cache.ts` (`pollDelay`, `isPageActive`; removed
  `prefetchToday`), `src/client/plugin.ts` (dropped prefetch call),
  `src/client/panel.ts` (`usePoller`, failure refs, accounts poll from payload)
- build: `index.js`, `client.js` rebuilt (bundles are committed)
- docs: `README.md`, `AGENTS.md`, `docs/00-project/current-state.md`,
  `docs/01-architecture/ui-loading-strategy.md`, `module-boundaries.md`,
  `architecture-overview.md`, `pricing-and-accounts.md`,
  `docs/05-domain/account-balance-schemes.md`,
  `docs/04-development/client-development.md`, `testing-guide.md`, this record

## 5. Contracts

- **Ledger**: none (unchanged).
- **HTTP routes**: unchanged surface (`summary`/`daily`/`accounts`/`panel`/
  exports); `accounts.enabled: false` does not change the AccountsPayload —
  the panel shows cached/empty data and the manual refresh still works.
- **Config**: `accounts.enabled` (boolean, default `true`) added;
  `accounts.refreshMs` range unchanged (1 min – 24 h, default 10 min).
- **UI state**: polling pauses while hidden/unfocused and backs off after
  failures; no data is fetched before the panel opens.
- **Privacy**: none (no new data leaves the Host).

## 6. Verification

- `npm run typecheck` — pass
- `npm run test` — 148 tests across 16 files, all pass (new: `pollDelay`
  backoff + `isPageActive`, `nextCycleDelay` backoff, disabled-registry no-op,
  registry never-rejects, destroyed-response and write-failure swallows, inline
  script parse/lazy markers)
- `npm run build` — index.js 101.8 kb, client.js 66.3 kb
- `npm run test:bundle` — client bundle smoke OK
- `npm run check` — all pass
- `node tools/check-contract.mjs` — packaging contract ok

Web-end verification (2026-12-07, live DSH Web host at 127.0.0.1:63298):

- Reloaded the plugin module on the running host (plugin manager disable/enable
  on `include:token-usage-statistic`; the profile links this checkout, so the
  rebuilt bundles take effect; `activation.json` shows a fresh `registered`
  receipt).
- `GET /token-usage-statistic/panel` now serves the lazy script
  (`visibilitychange`, `pollDelay`, no `setInterval(refresh)`) and the new
  footer; `api/summary` and `api/accounts` answer normally.
- Headless Chrome + CDP against the live panel page: first summary request at
  34 ms after open, then every ~15 s; with the summary route forced to HTTP 500
  via CDP `Fetch`, the next refresh was skipped to a ~30 s interval
  (30,058 ms) instead of 15 s — the failure backoff works in a real browser,
  and the page keeps its last rendered data instead of hammering the API.

Manual/UI checks (recommended follow-up): open the panel (first request on
open), switch windows (polling pauses, immediate refresh on return), disable
`accounts.enabled` (no background refresh; manual button still works).

## 7. Risks and rollback

- The DSH Desktop/Web panel focus check (`document.hasFocus()`) could pause
  polling in unusual embedding contexts; the standalone `/panel` page keeps
  focus-independent visibility checks. If a context regresses, `isPageActive`
  gating is a one-line relaxation.
- Backoff changes are confined to scheduling, not data: rollback is reverting
  this record's files and rebuilding `index.js`/`client.js`. No data migration.
- No version bump, tag, or publish was performed (unreleased `1.1.0` main).

## 8. Follow-ups

- Add a "上次刷新时间 / 下次轮询" indicator to the Accounts tab so backoff is
  visible to users.
- Consider surfacing `accounts.enabled` in the panel once the wire contract can
  afford a field.
