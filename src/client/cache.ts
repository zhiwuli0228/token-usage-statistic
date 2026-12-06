/**
 * Small client-side snapshot cache.
 *
 * The panel is opened repeatedly during a session. Keeping the last snapshot
 * for a range lets the first paint show real numbers while the fresh request
 * runs in the background, instead of a full-page loading state. Polling is
 * lazy: nothing is fetched until the panel is opened, requests pause while the
 * page is hidden or unfocused, and a failing API backs off instead of being
 * hammered.
 */

const PREFIX = 'token-usage-statistic:cache:v3:'
const TTL_MS = 30 * 60 * 1000

/** Upper bound for the adaptive poll delay after consecutive failures. */
const MAX_POLL_MS = 5 * 60 * 1000

export const SUMMARY_URL = '/token-usage-statistic/api/summary'
export const DAILY_URL = '/token-usage-statistic/api/daily'

interface CacheEntry<T> {
  at: number
  data: T
}

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

/** Read a fresh cache entry, or null when missing/expired/unreadable. */
export function readCache<T>(key: string): T | null {
  const target = storage()
  if (target === null) return null
  try {
    const raw = target.getItem(PREFIX + key)
    if (raw === null) return null
    const entry = JSON.parse(raw) as CacheEntry<T>
    if (typeof entry.at !== 'number' || Date.now() - entry.at > TTL_MS) return null
    return entry.data
  } catch {
    return null
  }
}

/** Write a cache entry; quota or private-mode failures are ignored. */
export function writeCache<T>(key: string, data: T): void {
  const target = storage()
  if (target === null) return
  try {
    target.setItem(PREFIX + key, JSON.stringify({ at: Date.now(), data }))
  } catch {
    /* ignore quota / disabled storage */
  }
}

/**
 * The adaptive delay before the next poll: the base interval on success,
 * doubled per consecutive failure and capped so a failing API is retried less
 * and less often instead of being hammered until it recovers.
 */
export function pollDelay(baseMs: number, failures: number, maxMs = MAX_POLL_MS): number {
  if (!Number.isFinite(baseMs) || baseMs <= 0) return 15000
  const count = Number.isFinite(failures) ? Math.max(0, Math.floor(failures)) : 0
  if (count === 0) return baseMs
  // The cap never drops below the base: a slow poll (for example a 10 minute
  // account refresh) still gets at least one doubling before it is capped.
  const cap = Math.max(maxMs, baseMs * 2)
  return Math.min(baseMs * 2 ** Math.min(count, 5), cap)
}

/**
 * Whether the page should poll right now: it must be on screen. The DSH panel
 * also requires focus, so switching away pauses requests until the user comes
 * back (lazy refresh).
 */
export function isPageActive(requireFocus = true): boolean {
  if (typeof document === 'undefined') return true
  if (document.visibilityState === 'hidden') return false
  if (requireFocus && typeof document.hasFocus === 'function' && !document.hasFocus()) return false
  return true
}

const RANGE_PREFETCH = [7, 30] as const
let prefetchingRanges = false

/**
 * Warm the wider windows after the panel is open.
 *
 * Runs at most once at a time and only fills missing entries, so opening the
 * plugin page does not create a burst of duplicate requests.
 */
export function prefetchRanges(): void {
  if (typeof fetch !== 'function' || prefetchingRanges) return
  prefetchingRanges = true
  void (async () => {
    try {
      for (const days of RANGE_PREFETCH) {
        if (readCache(`summary:${days}`) === null) {
          const response = await fetch(`${SUMMARY_URL}?days=${days}&recent=20`, { cache: 'no-store' })
          if (response.ok) writeCache(`summary:${days}`, await response.json())
        }
        if (readCache(`daily:${days}`) === null) {
          const response = await fetch(`${DAILY_URL}?days=${days}`, { cache: 'no-store' })
          if (response.ok) writeCache(`daily:${days}`, await response.json())
        }
      }
    } catch {
      /* prefetch is best-effort */
    } finally {
      prefetchingRanges = false
    }
  })()
}
