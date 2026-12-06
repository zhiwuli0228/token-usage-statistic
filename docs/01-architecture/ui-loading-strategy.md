# UI Loading Strategy

## Goal

The panel must show real data immediately. It must never block on the widest requested range.

## Default

The panel opens on **Today** (`days=1`), not 30 days.

## Progressive Hydration

When the user selects a wider range, the client widens in stages:

```text
1 day → 7 days → 30 days → all
```

Each stage replaces the previous snapshot. The UI keeps showing the last real data while the next stage loads.

`phase` values:

| Phase | Meaning |
| --- | --- |
| `today` | Only today's snapshot is shown |
| `partial` | A shorter window is shown while a wider one loads |
| `full` | The requested range is fully loaded |

## Cache

`src/client/cache.ts` stores snapshots in `localStorage` with a 30-minute TTL:

- `summary:1`, `summary:7`, `summary:30`, `summary:all`
- `daily:1`, `daily:7`, `daily:30`, `daily:all`

On mount, the hook uses the exact range cache if present, otherwise the widest shorter cache. It then refreshes only the missing part.

## Prefetch

- Nothing is fetched at client activation: the first request happens when the panel is opened.
- When the panel opens, after a short delay, it preloads 7-day and 30-day summary/daily snapshots.
- Prefetch is best-effort and deduplicated by a module-level guard.

## Polling

- The poll interval is the Host `refreshMs` setting (default 15 seconds, minimum 3 seconds).
- Polling only fetches the final requested range, not every stage.
- Polling is lazy: ticks while the document is hidden, or while the DSH window is unfocused, are skipped without a request.
- Returning to the panel (visibility or focus) triggers one immediate refresh.
- After a failed request the interval backs off exponentially (capped at 5 minutes) and resets on success, so a failing API is not hammered.
- The Accounts tab re-reads the snapshot no faster than the Host's `accounts.refreshMs` (default 10 minutes, minimum 1 minute).

## Request-Path Budget

The Host must not await slow auxiliary work in `summary` or `daily`:

- Session-title lookup runs in the background with a 30-second TTL.
- Workspace lookup is synchronous and cheap.
- Backfill runs independently and is not part of the request path.

## UX States

| State | Rendering |
| --- | --- |
| No cache, first load | `loading` |
| Cached data, refreshing | cached numbers + subtle progress notice |
| Partial stage | current data + "showing partial data" notice |
| Full range | no notice |
| Request failure | last data + error notice + retry |
