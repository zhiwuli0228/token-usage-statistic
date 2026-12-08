# Account Balance Schemes

## Discovery Sources

1. `deepseekAccount` Host service (DSH Desktop account).
2. `llm-deepseek` official API key.
3. `llm-pi-ai` providers matched by id or host.

## Built-in Schemes

| Scheme | Source |
| --- | --- |
| `deepseek-account` | `deepseekAccount.getBalance()` |
| `deepseek-api` | `GET /user/balance` |
| `moonshot` | Moonshot balance endpoint |
| `zai` | Z.AI balance endpoint |
| `openrouter` | OpenRouter credits endpoint |
| `orcarouter` | OrcaRouter balance endpoint |

Unmatched providers are shown as `unsupported`; no guessed request is made.

## Account View

```ts
interface AccountView {
  id: string
  displayName: string
  source: string
  status: 'ok' | 'error' | 'unsupported' | 'unconfigured'
  stale: boolean
  balance?: AccountBalance
  subscription?: AccountSubscription
  lastError: string | null
  updatedAt: number | null
}
```

A balance may contain total, topped-up, granted, used, and limit amounts.

A subscription may contain a plan name and quota windows with used/limit/remaining/reset time.

## Generic Monitors

`accounts.monitors` supports:

- `mode: balance` — map amount/currency fields
- `mode: subscription` — map plan and `windows` array
- `baseURL` — full HTTPS URL (loopback may use HTTP)
- `credentialRef` — resolved only inside the Host
- JSON Pointer fields

Explicit monitors override an auto-discovered account with the same id.

## Refresh

- Background refresh is controlled by `accounts.enabled` (default `true`).
- **Per-source switches** decide which balance endpoints participate. Every
  source participates by default; an explicit `false` removes it from discovery
  and from the snapshot (a cached row for a disabled source is hidden too):
  - `accounts.sources.desktopAccount` — DSH Desktop account (`deepseek-account`).
  - `accounts.sources.officialApi` — official DeepSeek API key (`deepseek-api`).
  - `accounts.sources.providers` — every `llm-pi-ai` provider (class switch).
  - `accounts.sources.monitors` — explicit `accounts.monitors`.
  - `accounts.providers[<id>]` — per-provider switch; absent means enabled.
  - `accounts.monitors[].enabled` — per-monitor switch (default `true`).
- The switches are declared in the plugin's Config schema, so the DSH settings
  UI renders them (and the loader validates them at activation).
- Default background refresh: 10 minutes (`accounts.refreshMs`, 1 minute to 24 hours).
- A failed cycle doubles the next wait (exponential backoff, capped at 30 minutes); a clean cycle resets it, so a failing provider endpoint is not hammered.
- Manual `refresh=1` triggers a refresh even while the background loop is disabled.
- Last successful normalized result is cached in `accounts.json`.
- A stale cache is served with `stale: true` until the next success.
- The client re-reads the snapshot no faster than `refreshMs` and never forces a refresh from a timer.

## Security

- No tokens, headers, API-key values, or raw JSON in responses/cache/exports.
- HTTPS only (loopback exception).
- No redirects.
- 15s timeout.
- 1 MiB response cap.
- URLs with embedded credentials are rejected.
