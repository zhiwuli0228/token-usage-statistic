# Change: Per-source balance-query switches with a settings-UI schema

Date: 2026-12-08
Status: implemented

## 1. Summary

Balance monitoring previously had a single master switch (`accounts.enabled`)
plus one frequency. The user needs to decide **which balance endpoints are
queried at all** — the DSH Desktop account, the official DeepSeek API key,
each `llm-pi-ai` provider, and each custom monitor — and to see those switches
in the DSH settings UI. This change adds per-source switches (every source on
by default), and declares the plugin's first `Config` schema so the settings
UI renders them and the loader validates the row config at activation.

## 2. Problem

Reported by the user (verbatim): 我没有看到账户以及官方api的查询接口的开关，这
个对我很重要，我必须要支持配置哪些接口需要统计，哪些不统计，默认每一个都统计，
但是需要支持开关。

The plugin declared no Config schema (`Config.listConfigs` reported
`status: absent`), so the DSH settings UI showed nothing and only
`accounts.enabled` existed — there was no way to keep, say, the desktop
account while stopping the official API query.

## 3. Approach

New per-source switches, all defaulting to enabled:

- `accounts.sources.desktopAccount` — DSH Desktop account (`deepseek-account`).
- `accounts.sources.officialApi` — official DeepSeek API key (`deepseek-api`).
- `accounts.sources.providers` — every `llm-pi-ai` provider (class switch).
- `accounts.sources.monitors` — explicit `accounts.monitors`.
- `accounts.providers[<id>]` — per-provider switch; absent means enabled.
- `accounts.monitors[].enabled` — per-monitor switch (default `true`).

A disabled source is neither discovered nor queried, and is excluded from the
snapshot — including a previously cached row (the registry seeds its disabled
id set in the constructor, so `loadCache` → `snapshot` already hides it).

To make the switches visible in the DSH settings UI, the Host bundle now
exports `export const Config = Schema.object({ ... })` built with
`@deepseek-ai/schemastery` (the same library the built-in DSH plugins use;
~3.19.0). `schemastery` is a devDependency and is bundled into `index.js`, so
the shipped artifact stays self-contained with no runtime dependency.

Rejected alternatives:

- Panel-UI toggles: the HTTP surface is read-only by design (ADR-0003), so a
  panel toggle cannot persist configuration without a write endpoint.
- Runtime `schemastery` dependency: the plugin keeps zero runtime
  dependencies; bundling the devDependency keeps that invariant.
- Fixed per-class switches only: the user asked for per-provider control too.

## 4. Affected modules

- `src/host/accounts/registry.ts` — `AccountsConfig.sources` /
  `AccountsConfig.providers`; `AccountMonitorConfig.enabled`; `discover()`
  filters disabled sources and seeds the disabled-id set; `snapshot()`
  excludes disabled ids.
- `src/host/config.ts` — resolves `accounts.sources` (only an explicit
  `false` disables) and `accounts.providers` (only an explicit `false`
  disables an id).
- `src/host/index.ts` — exports the `Config` schemastery schema with field
  descriptions.
- `esbuild.config.mjs` — host build no longer marks packages external, so
  `schemastery` is inlined.
- `package.json` — `@deepseek-ai/schemastery@~3.19.0` as a devDependency
  (pnpm-lock updated).
- Docs: `README.md` (config sample + account section), `account-balance-schemes.md`
  (Refresh), `current-state.md`, this record.

## 5. Contracts

- Ledger: none.
- HTTP: none — `AccountsPayload` shape is unchanged; disabled sources are
  simply absent from `accounts[]`.
- Config: `accounts.sources.*` (boolean, default `true`), `accounts.providers`
  (id → boolean, absent = enabled), `accounts.monitors[].enabled` (boolean,
  default `true`). Malformed values (0, null, strings) stay enabled, matching
  the existing lenient resolution.
- UI state: the plugin now has a Config schema (`status: schema`), so the DSH
  settings page renders the fields and the loader validates the row config at
  activation.
- Privacy: none.

## 6. Verification

- `npm run typecheck` — clean.
- `npm run test` — 154 tests / 16 files pass, including new cases: default
  sources all on; each class switch off removes its rows and issues no
  requests; per-provider switch off removes that provider only; monitor
  `enabled: false` hides it; a cached view of a disabled source is excluded
  after `loadCache`; config parsing defaults and malformed-value fallbacks.
- `npm run build` — `index.js` grows to ~141 kB (schemastery inlined) and
  still exports `Config`, `PACKAGE`, `apply`.
- `npm run test:bundle` and `node tools/check-contract.mjs` — pass.
- Live host (desktop profile): plugin disabled/enabled to reload the module;
  `Config.listConfigs` for `include:token-usage-statistic` reports
  `status: schema` with `accounts.sources.{desktopAccount,officialApi,
  providers,monitors}`, `accounts.providers`, and the other fields;
  `GET /api/accounts` still answers with all five discovered sources (default
  all-on).

## 7. Risks and rollback

- The settings UI renders the schema the loader projects; the projected
  `type: [object, null]` with `default` values matches how built-in DSH
  plugins' schemas appear, so the standard form renderer applies. The actual
  on-screen rendering of the `providers` dictionary could not be verified
  without browser control of the authenticated settings page.
- A row config with a key the schema does not declare is still accepted
  (projection shows no `additionalProperties: false`), so existing profiles
  keep loading.
- Rollback: remove the per-source keys; the registry falls back to all-on
  defaults. Revert the `Config` export to return `status: absent`.

## 8. Follow-ups

- Watch the settings UI for the `accounts.providers` dictionary editor; if the
  form renderer does not support it, fall back to a documented YAML-only field
  or an exclusion list.
- A future release (version bump) is needed to ship this to npm once the user
  asks.
