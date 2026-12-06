/**
 * The statistics panel.
 *
 * Presentation only: the Host owns aggregation, history and pricing, and this
 * file renders the snapshot it serves. Components are built with `h()` so the
 * bundle never imports React at build time — the shell supplies it at runtime.
 */

import type { ReactNode } from 'react'
import type { AccountBalance, AccountsPayload, AccountView, BudgetWindow } from '../host/accounts/types.js'
import type {
  CostRender,
  DailyPayload,
  DayDetailView,
  DayUsageView,
  ModelUsageView,
  ProviderUsageView,
  SessionUsageView,
  UsageSnapshot,
} from '../host/types.js'
import { DAILY_URL, SUMMARY_URL, isPageActive, pollDelay, prefetchRanges, readCache, writeCache } from './cache.js'
import { formatClock, formatCompact, formatCost, formatDateTime, formatInteger, formatMoney, formatPercent, shortSessionId } from './format.js'
import type { LocaleLike, Translate } from './i18n.js'
import { h, useCallback, useEffect, useRef, useState, useSyncExternalStore } from './react.js'

const DEFAULT_REFRESH_MS = 15000

/** Selectable trailing window; `all` means everything. */
type SummaryRange = '1' | '7' | '30' | 'all'

const RANGES: SummaryRange[] = ['1', '7', '30', 'all']

/** How much of the selected range is currently backed by real data. */
type LoadPhase = 'today' | 'partial' | 'full'

/**
 * Progressive stages: show today immediately, then widen the window. Each
 * stage replaces the previous snapshot, so the panel never blocks on the
 * slowest full-range query.
 */
function stageDays(range: SummaryRange): Array<number | null> {
  if (range === '1') return [1]
  if (range === '7') return [1, 7]
  if (range === '30') return [1, 7, 30]
  return [1, 7, 30, null]
}

function phaseOf(stage: number | null, final: number | null): LoadPhase {
  if (stage === final) return 'full'
  return stage === 1 ? 'today' : 'partial'
}

function isAbort(cause: unknown): boolean {
  return cause !== null && typeof cause === 'object' && (cause as { name?: string }).name === 'AbortError'
}

function isUsageSnapshot(value: unknown): value is UsageSnapshot {
  if (value === null || typeof value !== 'object') return false
  const candidate = value as Partial<UsageSnapshot>
  const totals = candidate.totals as { cost?: unknown } | undefined
  return (
    totals !== undefined &&
    typeof totals === 'object' &&
    totals !== null &&
    typeof totals.cost === 'object' &&
    totals.cost !== null &&
    Array.isArray(candidate.byProvider) &&
    Array.isArray(candidate.byDay) &&
    Array.isArray(candidate.sessions)
  )
}

function isDailyPayload(value: unknown): value is DailyPayload {
  return value !== null && typeof value === 'object' && Array.isArray((value as Partial<DailyPayload>).days)
}

/** Best cached snapshot for a range: exact, then the widest shorter window. */
function cachedSummary(range: SummaryRange): { data: UsageSnapshot; phase: LoadPhase; covered: number | null } | null {
  const exact = readCache<unknown>(`summary:${range}`)
  if (isUsageSnapshot(exact)) return { data: exact, phase: 'full', covered: range === 'all' ? null : Number(range) }
  if (range === '1') return null
  const requested = range === 'all' ? Number.POSITIVE_INFINITY : Number(range)
  for (const days of [30, 7, 1]) {
    if (days >= requested) continue
    const raw = readCache<unknown>(`summary:${days}`)
    if (isUsageSnapshot(raw)) return { data: raw, phase: days === 1 ? 'today' : 'partial', covered: days }
  }
  return null
}

function cachedDaily(range: SummaryRange): { data: DailyPayload; phase: LoadPhase; covered: number | null } | null {
  const exact = readCache<unknown>(`daily:${range}`)
  if (isDailyPayload(exact)) return { data: exact, phase: 'full', covered: range === 'all' ? null : Number(range) }
  if (range === '1') return null
  const requested = range === 'all' ? Number.POSITIVE_INFINITY : Number(range)
  for (const days of [30, 7, 1]) {
    if (days >= requested) continue
    const raw = readCache<unknown>(`daily:${days}`)
    if (isDailyPayload(raw)) return { data: raw, phase: days === 1 ? 'today' : 'partial', covered: days }
  }
  return null
}

const styles: Record<string, Record<string, string | number>> = {
  page: {
    boxSizing: 'border-box',
    height: '100%',
    overflow: 'auto',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '18px',
    padding: '0 clamp(20px, 4vw, 44px) 40px',
    color: 'var(--dsw-alias-label-primary, inherit)',
  },
  head: {
    boxSizing: 'border-box',
    width: '100%',
    maxWidth: '960px',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: '16px',
    paddingTop: 'calc(28px + var(--dsh-frame-top-clearance, 0px))',
  },
  title: { margin: 0, fontSize: '20px', fontWeight: 500, lineHeight: '28px' },
  subtitle: { margin: '4px 0 0', fontSize: '13px', lineHeight: '20px', color: 'var(--dsw-alias-label-secondary, inherit)' },
  headSide: { display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 },
  pill: {
    fontSize: '11px',
    color: 'var(--dsw-alias-label-secondary, inherit)',
    border: '0.5px solid var(--dsw-alias-border-l1, #e2e2e2)',
    borderRadius: '999px',
    padding: '2px 8px',
    whiteSpace: 'nowrap',
  },
  toolbar: {
    width: '100%',
    maxWidth: '960px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '12px',
    flexWrap: 'wrap',
  },
  segmented: {
    display: 'inline-flex',
    gap: '2px',
    padding: '2px',
    borderRadius: '10px',
    border: '0.5px solid var(--dsw-alias-border-l1, #e2e2e2)',
  },
  segment: {
    font: 'inherit',
    fontSize: '12px',
    lineHeight: '20px',
    padding: '2px 10px',
    borderRadius: '8px',
    border: 'none',
    background: 'transparent',
    color: 'var(--dsw-alias-label-secondary, inherit)',
    cursor: 'pointer',
  },
  segmentActive: {
    background: 'var(--dsw-alias-bg-layer-2, rgba(0,0,0,0.06))',
    color: 'var(--dsw-alias-label-primary, inherit)',
    fontWeight: 500,
  },
  ghostButton: {
    font: 'inherit',
    fontSize: '12px',
    lineHeight: '20px',
    padding: '3px 12px',
    borderRadius: '999px',
    border: '0.5px solid var(--dsw-alias-border-l1, #e2e2e2)',
    background: 'transparent',
    color: 'var(--dsw-alias-label-primary, inherit)',
    cursor: 'pointer',
  },
  metrics: {
    width: '100%',
    maxWidth: '960px',
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
    gap: '10px',
  },
  metric: {
    boxSizing: 'border-box',
    border: '0.5px solid var(--dsw-alias-border-l1, #e2e2e2)',
    borderRadius: '14px',
    background: 'var(--dsw-alias-bg-layer-1, transparent)',
    padding: '12px 14px',
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
    minWidth: 0,
  },
  metricLabel: { fontSize: '12px', color: 'var(--dsw-alias-label-secondary, inherit)' },
  metricValue: { fontSize: '20px', fontWeight: 600, lineHeight: '26px', fontVariantNumeric: 'tabular-nums' },
  metricNote: { fontSize: '11px', color: 'var(--dsw-alias-label-secondary, inherit)' },
  notice: {
    boxSizing: 'border-box',
    width: '100%',
    maxWidth: '960px',
    border: '0.5px solid var(--dsw-alias-border-l1, #e2e2e2)',
    borderRadius: '12px',
    padding: '9px 14px',
    fontSize: '12px',
    color: 'var(--dsw-alias-label-secondary, inherit)',
    background: 'var(--dsw-alias-bg-layer-1, transparent)',
  },
  noticeError: {
    boxSizing: 'border-box',
    width: '100%',
    maxWidth: '960px',
    border: '0.5px solid var(--dsw-alias-state-error-primary, #d33)',
    borderRadius: '12px',
    padding: '9px 14px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '12px',
    fontSize: '13px',
  },
  section: {
    boxSizing: 'border-box',
    width: '100%',
    maxWidth: '960px',
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
  },
  sectionTitle: { margin: 0, fontSize: '13px', fontWeight: 500 },
  tableWrap: {
    overflowX: 'auto',
    border: '0.5px solid var(--dsw-alias-border-l1, #e2e2e2)',
    borderRadius: '14px',
    background: 'var(--dsw-alias-bg-layer-1, transparent)',
  },
  table: { width: '100%', borderCollapse: 'collapse', fontSize: '13px' },
  th: {
    fontSize: '11px',
    fontWeight: 500,
    textTransform: 'uppercase',
    letterSpacing: '0.04em',
    color: 'var(--dsw-alias-label-secondary, inherit)',
    padding: '8px 12px',
    borderBottom: '0.5px solid var(--dsw-alias-border-l1, #e2e2e2)',
    whiteSpace: 'nowrap',
  },
  td: {
    padding: '7px 12px',
    borderBottom: '0.5px solid var(--dsw-alias-border-l1, #e2e2e2)',
    verticalAlign: 'middle',
    fontVariantNumeric: 'tabular-nums',
  },
  cellStrong: { fontWeight: 500 },
  cellMuted: { color: 'var(--dsw-alias-label-secondary, inherit)', fontSize: '12px' },
  hint: { margin: 0, fontSize: '13px', color: 'var(--dsw-alias-label-secondary, inherit)' },
  empty: {
    boxSizing: 'border-box',
    width: '100%',
    maxWidth: '960px',
    border: '0.5px solid var(--dsw-alias-border-l1, #e2e2e2)',
    borderRadius: '14px',
    background: 'var(--dsw-alias-bg-layer-1, transparent)',
    padding: '32px 20px',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '6px',
    textAlign: 'center',
  },
  emptyTitle: { margin: 0, fontSize: '14px', fontWeight: 500 },
  footer: {
    width: '100%',
    maxWidth: '960px',
    margin: '0 0 8px',
    fontSize: '11px',
    lineHeight: '18px',
    color: 'var(--dsw-alias-label-secondary, inherit)',
  },
  providerCard: {
    boxSizing: 'border-box',
    width: '100%',
    display: 'flex',
    flexDirection: 'column',
    gap: '6px',
    border: '0.5px solid var(--dsw-alias-border-l1, #e2e2e2)',
    borderRadius: '14px',
    background: 'var(--dsw-alias-bg-layer-1, transparent)',
    padding: '10px 12px',
  },
  providerHead: {
    display: 'flex',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: '12px',
  },
  providerName: { fontSize: '13px', fontWeight: 500 },
  providerStats: { fontSize: '12px', color: 'var(--dsw-alias-label-secondary, inherit)', fontVariantNumeric: 'tabular-nums' },
  budgetRow: {
    boxSizing: 'border-box',
    width: '100%',
    display: 'flex',
    flexDirection: 'column',
    gap: '6px',
  },
  budgetHead: { display: 'flex', justifyContent: 'space-between', gap: '12px', fontSize: '12px', color: 'var(--dsw-alias-label-secondary, inherit)' },
  progressTrack: {
    width: '100%',
    height: '6px',
    borderRadius: '999px',
    background: 'var(--dsw-alias-bg-layer-2, rgba(0,0,0,0.08))',
    overflow: 'hidden',
  },
  progressFill: { height: '100%', borderRadius: '999px', background: 'var(--dsw-alias-brand-primary, #2563eb)' },
  accountCard: {
    boxSizing: 'border-box',
    width: '100%',
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
    border: '0.5px solid var(--dsw-alias-border-l1, #e2e2e2)',
    borderRadius: '14px',
    background: 'var(--dsw-alias-bg-layer-1, transparent)',
    padding: '12px 14px',
  },
  accountHead: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' },
  accountName: { fontSize: '14px', fontWeight: 500 },
  accountBadge: {
    fontSize: '11px',
    borderRadius: '999px',
    padding: '1px 8px',
    border: '0.5px solid var(--dsw-alias-border-l1, #e2e2e2)',
    color: 'var(--dsw-alias-label-secondary, inherit)',
    whiteSpace: 'nowrap',
  },
  accountBadgeError: { borderColor: 'var(--dsw-alias-state-error-primary, #d33)', color: 'var(--dsw-alias-state-error-primary, #d33)' },
  accountBadgeWarn: { borderColor: 'var(--dsw-alias-state-warn-primary, #d97706)', color: 'var(--dsw-alias-state-warn-primary, #d97706)' },
  accountFigures: { display: 'flex', flexWrap: 'wrap', gap: '16px' },
  figure: { display: 'flex', flexDirection: 'column', gap: '2px', minWidth: '90px' },
  figureLabel: { fontSize: '11px', color: 'var(--dsw-alias-label-secondary, inherit)' },
  figureValue: { fontSize: '16px', fontWeight: 600, fontVariantNumeric: 'tabular-nums' },
  quotaRow: { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '12px', fontSize: '12px' },
  quotaLabel: { color: 'var(--dsw-alias-label-secondary, inherit)' },
  exportItem: {
    boxSizing: 'border-box',
    width: '100%',
    display: 'flex',
    flexDirection: 'column',
    gap: '6px',
    border: '0.5px solid var(--dsw-alias-border-l1, #e2e2e2)',
    borderRadius: '14px',
    padding: '12px 14px',
    background: 'var(--dsw-alias-bg-layer-1, transparent)',
  },
  exportLink: {
    alignSelf: 'flex-start',
    font: 'inherit',
    fontSize: '13px',
    lineHeight: '20px',
    padding: '4px 12px',
    borderRadius: '999px',
    border: '0.5px solid var(--dsw-alias-border-l1, #e2e2e2)',
    color: 'var(--dsw-alias-label-primary, inherit)',
    textDecoration: 'none',
  },
  exportHint: { margin: 0, fontSize: '12px', color: 'var(--dsw-alias-label-secondary, inherit)' },
  chart: {
    boxSizing: 'border-box',
    width: '100%',
    maxWidth: '960px',
    display: 'flex',
    flexDirection: 'column',
    gap: '12px',
  },
  chartHead: {
    display: 'flex',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: '12px',
    flexWrap: 'wrap',
  },
  chartTitleGroup: { display: 'flex', flexDirection: 'column', gap: '2px' },
  chartPlot: {
    boxSizing: 'border-box',
    width: '100%',
    height: '200px',
    display: 'flex',
    alignItems: 'flex-end',
    gap: '3px',
    padding: '12px 0 34px',
    borderBottom: '0.5px solid var(--dsw-alias-border-l1, #e2e2e2)',
  },
  chartBarCol: {
    flex: 1,
    minWidth: 0,
    height: '100%',
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: '4px',
    border: 'none',
    background: 'transparent',
    cursor: 'pointer',
    padding: 0,
  },
  chartBar: {
    width: '100%',
    maxWidth: '24px',
    minHeight: '2px',
    borderRadius: '4px 4px 0 0',
    background: 'var(--dsw-alias-brand-primary, #2563eb)',
    opacity: 0.35,
  },
  chartBarActive: {
    background: 'var(--dsw-alias-brand-primary, #2563eb)',
    opacity: 1,
  },
  chartLabel: {
    position: 'absolute',
    bottom: '-26px',
    left: '50%',
    transform: 'translateX(-50%)',
    fontSize: '10px',
    color: 'var(--dsw-alias-label-secondary, inherit)',
    whiteSpace: 'nowrap',
  },
  chartHint: { margin: 0, fontSize: '12px', color: 'var(--dsw-alias-label-secondary, inherit)' },
  dayDetail: {
    boxSizing: 'border-box',
    width: '100%',
    maxWidth: '960px',
    display: 'flex',
    flexDirection: 'column',
    gap: '10px',
  },
  dayDetailHead: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '12px' },
}

interface Column<T> {
  key: string
  label: string
  align?: 'left' | 'right'
  render?: (row: T) => ReactNode
}

/** A small themed table. */
function DataTable<T>(props: { columns: Column<T>[]; rows: T[]; empty: string; rowKey: (row: T, index: number) => string }) {
  if (props.rows.length === 0) return h('p', { style: styles.hint }, props.empty)
  return h(
    'div',
    { style: styles.tableWrap },
    h('table', { style: styles.table }, [
      h(
        'thead',
        { key: 'head' },
        h(
          'tr',
          null,
          props.columns.map((column) =>
            h('th', { key: column.key, style: { ...styles.th, textAlign: column.align ?? 'left' } }, column.label),
          ),
        ),
      ),
      h(
        'tbody',
        { key: 'body' },
        props.rows.map((row, index) =>
          h(
            'tr',
            { key: props.rowKey(row, index) },
            props.columns.map((column) =>
              h(
                'td',
                { key: column.key, style: { ...styles.td, textAlign: column.align ?? 'left' } },
                column.render === undefined
                  ? ((row as Record<string, unknown>)[column.key] as ReactNode)
                  : column.render(row),
              ),
            ),
          ),
        ),
      ),
    ]),
  )
}

/** One metric card. */
function Metric(props: { label: string; value: string; note?: string; title?: string }) {
  return h('div', { style: styles.metric, title: props.title }, [
    h('span', { key: 'label', style: styles.metricLabel }, props.label),
    h('span', { key: 'value', style: styles.metricValue }, props.value),
    props.note === undefined ? null : h('span', { key: 'note', style: styles.metricNote }, props.note),
  ])
}

/** Exact value in a numeric cell, grouped text on screen. */
function numeric(value: number) {
  return h('span', { title: formatInteger(value) }, formatInteger(value))
}

/** Re-render when the active locale or any dictionary changes. */
function useLocaleRevision(locale: LocaleLike): number {
  return useSyncExternalStore(
    useCallback((onChange: () => void) => locale.subscribe(onChange), [locale]),
    useCallback(() => locale.getSnapshot().revision, [locale]),
    useCallback(() => 0, []),
  )
}

/**
 * Lazy adaptive polling.
 *
 * The tick only fires while the page is visible and focused; while the user is
 * away the timer idles without requesting anything. On return (visibility or
 * focus) one refresh runs immediately. After consecutive failures the interval
 * backs off exponentially; a success resets it. `onTick` and `failuresRef` must
 * be stable (a `useCallback` and a `useRef`), otherwise the effect would reset
 * the timer on every render and defeat the backoff.
 */
function usePoller(baseMs: number, onTick: () => void, failuresRef: { current: number }): void {
  useEffect(() => {
    if (typeof document === 'undefined') return
    let timer: ReturnType<typeof setTimeout> | undefined
    let stopped = false
    const schedule = (delay: number): void => {
      if (stopped) return
      if (timer !== undefined) clearTimeout(timer)
      timer = setTimeout(() => {
        if (!isPageActive()) {
          schedule(baseMs)
          return
        }
        onTick()
        schedule(pollDelay(baseMs, failuresRef.current))
      }, delay)
    }
    const wake = (): void => {
      if (!isPageActive()) return
      if (timer !== undefined) clearTimeout(timer)
      onTick()
      schedule(pollDelay(baseMs, failuresRef.current))
    }
    schedule(baseMs)
    document.addEventListener('visibilitychange', wake)
    document.addEventListener('focus', wake)
    return () => {
      stopped = true
      if (timer !== undefined) clearTimeout(timer)
      document.removeEventListener('visibilitychange', wake)
      document.removeEventListener('focus', wake)
    }
  }, [baseMs, onTick, failuresRef])
}

interface SummaryState {
  data: UsageSnapshot | null
  error: string | null
  loading: boolean
  phase: LoadPhase
  refresh: () => void
}

/** Read the Host snapshot with polling and a manual refresh. */
function useSummary(range: SummaryRange): SummaryState {
  const [data, setData] = useState<UsageSnapshot | null>(() => cachedSummary(range)?.data ?? null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [phase, setPhase] = useState<LoadPhase>(() => cachedSummary(range)?.phase ?? 'today')
  const [nonce, setNonce] = useState(0)
  const loadedRange = useRef<SummaryRange | null>(null)
  const failures = useRef(0)

  const configured = data?.config?.refreshMs
  const refreshMs = typeof configured === 'number' && Number.isFinite(configured) ? Math.max(3000, configured) : DEFAULT_REFRESH_MS

  useEffect(() => {
    let cancelled = false
    const controller = new AbortController()
    const isPoll = loadedRange.current === range
    loadedRange.current = range
    const finalStage = stageDays(range).at(-1) ?? null
    let stages: Array<number | null>
    if (isPoll) {
      stages = [finalStage]
    } else {
      const cached = cachedSummary(range)
      if (cached !== null) {
        setData(cached.data)
        setPhase(cached.phase)
        stages =
          cached.phase === 'full'
            ? [finalStage]
            : stageDays(range).filter((stage) => stage === null || stage > (cached.covered ?? 0))
        if (stages.length === 0) stages = [finalStage]
      } else {
        stages = stageDays(range)
      }
    }

    const load = async (): Promise<void> => {
      setLoading(true)
      let failed = false
      for (const stage of stages) {
        try {
          const response = await fetch(`${SUMMARY_URL}?days=${stage === null ? 'all' : encodeURIComponent(String(stage))}&recent=20`, {
            cache: 'no-store',
            signal: controller.signal,
          })
          if (!response.ok) throw new Error(`HTTP ${response.status}`)
          const payload = (await response.json()) as UsageSnapshot
          if (cancelled) return
          failures.current = 0
          setData(payload)
          setError(null)
          setPhase(phaseOf(stage, finalStage))
          writeCache(`summary:${stage === null ? 'all' : stage}`, payload)
          if (stage === finalStage) writeCache(`summary:${range}`, payload)
        } catch (cause) {
          if (cancelled || isAbort(cause)) return
          setError(cause instanceof Error ? cause.message : String(cause))
          loadedRange.current = null
          failed = true
          break
        }
      }
      if (failed) failures.current += 1
      if (!cancelled) setLoading(false)
    }
    void load()
    return () => {
      cancelled = true
      controller.abort()
    }
  }, [range, nonce])

  const refresh = useCallback(() => setNonce((value) => value + 1), [])
  usePoller(refreshMs, refresh, failures)
  return { data, error, loading, phase, refresh }
}

function rangeLabel(range: SummaryRange, translate: Translate): string {
  if (range === '1') return translate('rangeToday')
  if (range === '7') return translate('range7')
  if (range === '30') return translate('range30')
  return translate('rangeAll')
}

interface DailyState {
  data: DailyPayload | null
  error: string | null
  loading: boolean
  phase: LoadPhase
  refresh: () => void
}

/** Read the daily drill-down snapshot with polling. */
function useDaily(range: SummaryRange): DailyState {
  const [data, setData] = useState<DailyPayload | null>(() => cachedDaily(range)?.data ?? null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [phase, setPhase] = useState<LoadPhase>(() => cachedDaily(range)?.phase ?? 'today')
  const [nonce, setNonce] = useState(0)
  const loadedRange = useRef<SummaryRange | null>(null)
  const failures = useRef(0)

  useEffect(() => {
    let cancelled = false
    const controller = new AbortController()
    const isPoll = loadedRange.current === range
    loadedRange.current = range
    const finalStage = stageDays(range).at(-1) ?? null
    let stages: Array<number | null>
    if (isPoll) {
      stages = [finalStage]
    } else {
      const cached = cachedDaily(range)
      if (cached !== null) {
        setData(cached.data)
        setPhase(cached.phase)
        stages =
          cached.phase === 'full'
            ? [finalStage]
            : stageDays(range).filter((stage) => stage === null || stage > (cached.covered ?? 0))
        if (stages.length === 0) stages = [finalStage]
      } else {
        stages = stageDays(range)
      }
    }

    const load = async (): Promise<void> => {
      setLoading(true)
      let failed = false
      for (const stage of stages) {
        try {
          const response = await fetch(`${DAILY_URL}?days=${stage === null ? 'all' : encodeURIComponent(String(stage))}`, {
            cache: 'no-store',
            signal: controller.signal,
          })
          if (!response.ok) throw new Error(`HTTP ${response.status}`)
          const payload = (await response.json()) as DailyPayload
          if (cancelled) return
          failures.current = 0
          setData(payload)
          setError(null)
          setPhase(phaseOf(stage, finalStage))
          writeCache(`daily:${stage === null ? 'all' : stage}`, payload)
          if (stage === finalStage) writeCache(`daily:${range}`, payload)
        } catch (cause) {
          if (cancelled || isAbort(cause)) return
          setError(cause instanceof Error ? cause.message : String(cause))
          loadedRange.current = null
          failed = true
          break
        }
      }
      if (failed) failures.current += 1
      if (!cancelled) setLoading(false)
    }
    void load()
    return () => {
      cancelled = true
      controller.abort()
    }
  }, [range, nonce])

  const refresh = useCallback(() => setNonce((value) => value + 1), [])
  usePoller(DEFAULT_REFRESH_MS, refresh, failures)
  return { data, error, loading, phase, refresh }
}

/** Model table columns, shared by every provider card and day detail. */
function modelColumns(translate: Translate): Column<ModelUsageView>[] {
  return [
    { key: 'model', label: translate('model'), render: (row) => h('span', { style: styles.cellStrong, title: row.key }, row.model) },
    { key: 'calls', label: translate('calls'), align: 'right', render: (row) => numeric(row.calls) },
    { key: 'tokens', label: translate('tokens'), align: 'right', render: (row) => numeric(row.tokens) },
    { key: 'cacheHit', label: translate('cacheHit'), align: 'right', render: (row) => formatPercent(row.cacheHitRate) },
    { key: 'cost', label: translate('cost'), align: 'right', render: (row) => formatCost(row.cost) },
  ]
}

/** Render a session name with its workspace and id. */
function SessionNameCell(props: { row: SessionUsageView }) {
  const { row } = props
  const hasName = row.name !== null && row.name.length > 0
  const hasWorkspace = row.workspace !== null && row.workspace.length > 0
  return h('div', { style: { display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0 } }, [
    h(
      'span',
      {
        key: 'primary',
        style: { ...styles.cellStrong, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
        title: row.sessionId,
      },
      hasName ? row.name : shortSessionId(row.sessionId),
    ),
    hasWorkspace
      ? h(
          'span',
          {
            key: 'workspace',
            style: { ...styles.cellMuted, fontSize: '11px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
            title: row.workspace ?? undefined,
          },
          row.workspace,
        )
      : null,
    hasName
      ? h(
          'span',
          {
            key: 'id',
            style: { ...styles.cellMuted, fontSize: '11px' },
            title: row.sessionId,
          },
          shortSessionId(row.sessionId),
        )
      : null,
  ])
}

/** Session table columns, shared by the usage list and day detail. */
function sessionColumns(translate: Translate): Column<SessionUsageView>[] {
  return [
    {
      key: 'sessionId',
      label: translate('session'),
      render: (row) => h(SessionNameCell, { row }),
    },
    { key: 'calls', label: translate('calls'), align: 'right', render: (row) => numeric(row.calls) },
    { key: 'tokens', label: translate('tokens'), align: 'right', render: (row) => numeric(row.tokens) },
    { key: 'cost', label: translate('cost'), align: 'right', render: (row) => formatCost(row.cost as CostRender) },
    { key: 'lastUsed', label: translate('lastUsed'), align: 'right', render: (row) => formatDateTime(row.lastAt) },
  ]
}

/** Drill-down tables for one selected day. */
function DayDetail(props: { day: DayDetailView; translate: Translate }) {
  const { day, translate } = props
  return h('div', { style: styles.dayDetail }, [
    h('div', { key: 'head', style: styles.dayDetailHead }, [
      h('h2', { key: 'title', style: styles.sectionTitle }, translate('dayDetailTitle').replace('{{day}}', day.day)),
      h('span', { key: 'summary', style: styles.cellMuted }, `${formatInteger(day.calls)} ${translate('calls')} · ${formatCompact(day.tokens)} ${translate('tokens')} · ${formatCost(day.cost)}`),
    ]),
    h('section', { key: 'sessions', style: styles.section }, [
      h('h3', { key: 'title', style: styles.sectionTitle }, translate('dayDetailSessions')),
      h(DataTable<SessionUsageView>, {
        key: 'table',
        columns: sessionColumns(translate),
        rows: day.sessions,
        empty: translate('empty'),
        rowKey: (row: SessionUsageView) => row.sessionId,
      }),
    ]),
    h('section', { key: 'models', style: styles.section }, [
      h('h3', { key: 'title', style: styles.sectionTitle }, translate('dayDetailModels')),
      h(DataTable<ModelUsageView>, {
        key: 'table',
        columns: modelColumns(translate),
        rows: day.models,
        empty: translate('empty'),
        rowKey: (row: ModelUsageView) => row.key,
      }),
    ]),
  ])
}

type ChartMetric = 'tokens' | 'calls' | 'cost'

const METRIC_LABELS: Record<ChartMetric, string> = {
  tokens: 'chartMetricTokens',
  calls: 'chartMetricCalls',
  cost: 'chartMetricCost',
}

function chartValueOf(day: DayDetailView, metric: ChartMetric): number {
  if (metric === 'calls') return day.calls
  if (metric === 'cost') return day.cost.amount ?? 0
  return day.tokens
}

function chartLabelOf(day: DayDetailView, metric: ChartMetric): string {
  if (metric === 'cost') return formatCost(day.cost)
  const value = metric === 'calls' ? day.calls : day.tokens
  return formatCompact(value)
}

/** Simple flex bar chart with dates below each bar. */
function DailyChart(props: {
  days: DayDetailView[]
  metric: ChartMetric
  onMetricChange: (metric: ChartMetric) => void
  selectedDay: string | null
  onSelectDay: (day: string) => void
  phase: LoadPhase
  translate: Translate
}) {
  const { days, metric, onMetricChange, selectedDay, onSelectDay, phase, translate } = props
  if (days.length === 0) {
    if (phase !== 'full') return h('p', { style: styles.chartHint }, translate('loading'))
    return h('div', { style: styles.empty }, [h('p', { key: 'title', style: styles.emptyTitle }, translate('chartEmpty'))])
  }
  const max = Math.max(...days.map((day) => chartValueOf(day, metric)))
  const total = days.reduce((sum, day) => sum + chartValueOf(day, metric), 0)
  const costCurrency = days.find((day) => day.cost.currency !== null)?.cost.currency ?? null
  const costComplete = days.every((day) => day.cost.amount !== null)
  const totalText =
    metric === 'cost'
      ? costComplete
        ? formatMoney(total, costCurrency)
        : translate('budgetIncomplete')
      : `${metric === 'calls' ? formatInteger(total) : formatCompact(total)} ${translate(metric === 'calls' ? 'calls' : 'tokens')}`
  const plotHeight = 160
  const labelStep = Math.max(1, Math.ceil(days.length / 10))
  return h('div', { style: styles.chart }, [
    h('div', { key: 'head', style: styles.chartHead }, [
      h('div', { key: 'titleGroup', style: styles.chartTitleGroup }, [
        h('h2', { key: 'title', style: styles.sectionTitle }, translate('chartTitle')),
        h(
          'p',
          { key: 'summary', style: styles.chartHint },
          `${translate('chartCurrent')}: ${translate(METRIC_LABELS[metric])} · ${translate('total')} ${totalText}`,
        ),
      ]),
      h(
        'div',
        { key: 'metricPicker', style: styles.segmented, role: 'group', 'aria-label': translate('chartTitle') },
        (['tokens', 'calls', 'cost'] as ChartMetric[]).map((candidate) =>
          h(
            'button',
            {
              key: candidate,
              type: 'button',
              'aria-pressed': metric === candidate,
              onClick: () => onMetricChange(candidate),
              style: metric === candidate ? { ...styles.segment, ...styles.segmentActive } : styles.segment,
            },
            translate(METRIC_LABELS[candidate]),
          ),
        ),
      ),
    ]),
    h(
      'div',
      { key: 'plot', style: styles.chartPlot },
      days.map((day, index) => {
        const value = chartValueOf(day, metric)
        const barHeight = max > 0 ? Math.max(2, (value / max) * plotHeight) : 2
        const selected = selectedDay === day.day
        return h(
          'button',
          {
            key: day.day,
            type: 'button',
            title: `${day.day}: ${chartLabelOf(day, metric)}`,
            onClick: () => onSelectDay(day.day),
            style: { ...styles.chartBarCol, position: 'relative' },
          },
          [
            h('div', {
              key: 'bar',
              style: {
                ...styles.chartBar,
                height: `${barHeight}px`,
                ...(selected ? styles.chartBarActive : {}),
              },
            }),
            index % labelStep === 0 || index === days.length - 1
              ? h('span', { key: 'label', style: styles.chartLabel }, day.day.slice(5))
              : null,
          ],
        )
      }),
    ),
    h('p', { key: 'hint', style: styles.chartHint }, translate('chartHint')),
  ])
}

/** One provider group with its model ranking. */
function ProviderCard(props: { provider: ProviderUsageView; translate: Translate }) {
  const { provider, translate } = props
  return h('div', { style: styles.providerCard }, [
    h('div', { key: 'head', style: styles.providerHead }, [
      h('span', { key: 'name', style: styles.providerName }, provider.provider),
      h(
        'span',
        { key: 'stats', style: styles.providerStats },
        `${formatCompact(provider.tokens)} · ${formatCost(provider.cost)}`,
      ),
    ]),
    h(DataTable<ModelUsageView>, {
      key: 'models',
      columns: modelColumns(translate),
      rows: provider.models,
      empty: translate('empty'),
      rowKey: (row: ModelUsageView) => row.key,
    }),
  ])
}

/** The statistics page. */
type PanelTab = 'usage' | 'accounts' | 'export'

const ACCOUNTS_URL = '/token-usage-statistic/api/accounts'
const EXPORTS = {
  daily: '/token-usage-statistic/api/export/daily.csv',
  sessions: '/token-usage-statistic/api/export/sessions.csv',
  json: '/token-usage-statistic/api/export.json',
} as const

function figureOf(label: string, value: string): ReactNode {
  return h('div', { style: styles.figure }, [
    h('span', { key: 'label', style: styles.figureLabel }, label),
    h('span', { key: 'value', style: styles.figureValue }, value),
  ])
}

function quotaText(
  window: { used: number | null; limit: number | null; remaining: number | null; unit: string | null },
  translate: Translate,
): string {
  const unit = window.unit === null ? '' : ` ${window.unit}`
  if (window.used !== null && window.limit !== null) return `${formatInteger(window.used)} / ${formatInteger(window.limit)}${unit}`
  if (window.remaining !== null) return `${formatInteger(window.remaining)}${unit} ${translate('accountsWindowRemaining')}`
  if (window.limit !== null) return `${formatInteger(window.limit)}${unit}`
  return '—'
}

/** One budget progress row; renders nothing when no limit is configured. */
function BudgetBar(props: { label: string; window: BudgetWindow | undefined; translate: Translate }) {
  const window = props.window
  if (window === undefined || window.limit === null) return null
  const incomplete = !window.costComplete || window.percent === null
  const fill = incomplete ? 0 : Math.max(0, Math.min(100, window.percent ?? 0))
  const color =
    window.level === 'exceeded'
      ? 'var(--dsw-alias-state-error-primary, #d33)'
      : window.level === 'warn'
        ? 'var(--dsw-alias-state-warn-primary, #d97706)'
        : 'var(--dsw-alias-brand-primary, #2563eb)'
  const value = incomplete
    ? props.translate('budgetIncomplete')
    : `${formatMoney(window.spend ?? 0, window.currency)} / ${formatMoney(window.limit, window.currency)} · ${(window.percent ?? 0).toFixed(1)}%`
  return h('div', { style: styles.budgetRow }, [
    h('div', { key: 'head', style: styles.budgetHead }, [
      h('span', { key: 'label' }, props.label),
      h('span', { key: 'value' }, value),
    ]),
    h(
      'div',
      { key: 'track', style: styles.progressTrack },
      h('div', { style: { ...styles.progressFill, width: `${fill}%`, background: color } }),
    ),
  ])
}

/** One account card. */
function AccountCard(props: { account: AccountView; translate: Translate }) {
  const { account, translate } = props
  const badgeText =
    account.status === 'ok'
      ? translate('accountsStatusOk')
      : account.status === 'error'
        ? translate('accountsStatusError')
        : account.status === 'unsupported'
          ? translate('accountsStatusUnsupported')
          : translate('accountsStatusUnconfigured')
  const badgeStyle =
    account.status === 'error'
      ? { ...styles.accountBadge, ...styles.accountBadgeError }
      : account.status === 'unconfigured' || account.status === 'unsupported'
        ? styles.accountBadge
        : account.stale
          ? { ...styles.accountBadge, ...styles.accountBadgeWarn }
          : styles.accountBadge

  const children: ReactNode[] = [
    h('div', { key: 'head', style: styles.accountHead }, [
      h('span', { key: 'name', style: styles.accountName }, account.displayName),
      h(
        'span',
        { key: 'badge', style: badgeStyle },
        account.stale && account.status === 'ok' ? `${badgeText} · ${translate('accountsStale')}` : badgeText,
      ),
    ]),
  ]

  const balance: AccountBalance | undefined = account.balance
  if (balance !== undefined) {
    const figures: ReactNode[] = [figureOf(translate('accountsBalance'), formatMoney(balance.total, balance.currency))]
    if (balance.toppedUp !== null) figures.push(figureOf(translate('accountsToppedUp'), formatMoney(balance.toppedUp, balance.currency)))
    if (balance.granted !== null) figures.push(figureOf(translate('accountsGranted'), formatMoney(balance.granted, balance.currency)))
    if (balance.used !== null) figures.push(figureOf(translate('accountsUsed'), formatMoney(balance.used, balance.currency)))
    if (balance.limit !== null) figures.push(figureOf(translate('accountsLimit'), formatMoney(balance.limit, balance.currency)))
    children.push(h('div', { key: 'figures', style: styles.accountFigures }, figures))
  }

  if (account.subscription !== undefined) {
    children.push(
      h('div', { key: 'plan', style: styles.quotaRow }, [
        h('span', { key: 'label', style: styles.quotaLabel }, translate('accountsPlan')),
        h('span', { key: 'value' }, account.subscription.plan ?? '—'),
      ]),
    )
    if (account.subscription.windows.length === 0) {
      children.push(h('p', { key: 'noquota', style: styles.exportHint }, translate('accountsNoQuota')))
    } else {
      children.push(
        h(
          'div',
          { key: 'windows', style: { display: 'flex', flexDirection: 'column', gap: '4px' } },
          account.subscription.windows.map((window) =>
            h('div', { key: window.id, style: styles.quotaRow }, [
              h('span', { key: 'label', style: styles.quotaLabel }, window.label),
              h('span', { key: 'value' }, quotaText(window, translate)),
            ]),
          ),
        ),
      )
    }
  }

  if (account.lastError !== null) children.push(h('p', { key: 'error', style: styles.exportHint }, account.lastError))
  if (account.status === 'unconfigured') {
    children.push(h('p', { key: 'hint', style: styles.exportHint }, translate('accountsSignInHint')))
  }
  return h('div', { style: styles.accountCard }, children)
}

interface AccountsState {
  data: AccountsPayload | null
  error: string | null
  loading: boolean
  refresh: () => void
}

/** Read the account snapshot, with a forced refresh and a slow poll. */
function useAccounts(): AccountsState {
  const [data, setData] = useState<AccountsPayload | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [request, setRequest] = useState<{ nonce: number; force: boolean }>({ nonce: 0, force: false })
  const failures = useRef(0)

  // The client only re-reads the snapshot; refresh it no faster than the Host
  // refreshes the underlying balances (accounts.refreshMs), at least a minute.
  const configured = data?.refreshMs
  const refreshMs = typeof configured === 'number' && Number.isFinite(configured) ? Math.max(60000, configured) : 600000

  useEffect(() => {
    let cancelled = false
    const controller = new AbortController()
    const load = async (): Promise<void> => {
      try {
        const url = request.force ? `${ACCOUNTS_URL}?refresh=1` : ACCOUNTS_URL
        const response = await fetch(url, { cache: 'no-store', signal: controller.signal })
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        const payload = (await response.json()) as AccountsPayload
        if (cancelled) return
        failures.current = 0
        setData(payload)
        setError(null)
      } catch (cause) {
        if (cancelled) return
        if (cause !== null && typeof cause === 'object' && (cause as { name?: string }).name === 'AbortError') return
        failures.current += 1
        setError(cause instanceof Error ? cause.message : String(cause))
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    setLoading(true)
    void load()
    return () => {
      cancelled = true
      controller.abort()
    }
  }, [request])

  const poll = useCallback(() => setRequest((value) => ({ nonce: value.nonce + 1, force: false })), [])
  const refresh = useCallback(() => setRequest((value) => ({ nonce: value.nonce + 1, force: true })), [])
  usePoller(refreshMs, poll, failures)
  return { data, error, loading, refresh }
}

/** Accounts tab. */
function AccountsPage(props: { translate: Translate; locale: LocaleLike }) {
  useLocaleRevision(props.locale)
  const { data, error, loading, refresh } = useAccounts()
  const translate = props.translate
  const children: ReactNode[] = [
    h(
      'div',
      { key: 'toolbar', style: styles.toolbar },
      h('span', { key: 'updated', style: styles.cellMuted }, data === null ? '' : `${translate('accountsUpdated')} ${formatClock(data.generatedAt)}`),
      h(
        'button',
        { key: 'refresh', type: 'button', onClick: refresh, disabled: loading, style: styles.ghostButton },
        translate('accountsRefresh'),
      ),
    ),
  ]

  if (error !== null) {
    children.push(
      h('div', { key: 'error', style: styles.noticeError, role: 'alert' }, `${translate('accountsError')} · ${error}`),
    )
  }
  if (data === null) {
    children.push(h('p', { key: 'loading', style: styles.hint }, translate('accountsLoading')))
  } else if (data.accounts.length === 0) {
    children.push(
      h('div', { key: 'empty', style: styles.empty }, [
        h('p', { key: 'title', style: styles.emptyTitle }, translate('accountsEmpty')),
      ]),
    )
  } else {
    children.push(
      h(
        'div',
        { key: 'list', style: { ...styles.section, gap: '10px' } },
        data.accounts.map((account) => h(AccountCard, { key: account.id, account, translate })),
      ),
    )
  }
  children.push(h('p', { key: 'note', style: styles.footer }, translate('accountsNote')))
  return h('div', { style: { display: 'contents' } }, children)
}

/** Export tab. */
function ExportPage(props: { translate: Translate }) {
  const translate = props.translate
  const links = [
    { key: 'daily', href: EXPORTS.daily, file: 'token-usage-daily.csv', title: translate('exportDaily'), hint: translate('exportDailyHint') },
    { key: 'sessions', href: EXPORTS.sessions, file: 'token-usage-sessions.csv', title: translate('exportSessions'), hint: translate('exportSessionsHint') },
    { key: 'json', href: EXPORTS.json, file: 'token-usage-export.json', title: translate('exportJson'), hint: translate('exportJsonHint') },
  ]
  return h('div', { style: { display: 'contents' } }, [
    h(
      'div',
      { key: 'list', style: { ...styles.section, gap: '10px' } },
      links.map((link) =>
        h('div', { key: link.key, style: styles.exportItem }, [
          h('a', { key: 'link', href: link.href, download: link.file, style: styles.exportLink }, link.title),
          h('p', { key: 'hint', style: styles.exportHint }, link.hint),
        ]),
      ),
    ),
    h('p', { key: 'note', style: styles.footer }, translate('exportNote')),
  ])
}

/** The statistics page. */
export function Panel(props: { translate: Translate; locale: LocaleLike }) {
  useLocaleRevision(props.locale)
  const translate = props.translate
  const [tab, setTab] = useState<PanelTab>('usage')
  const [range, setRange] = useState<SummaryRange>('1')
  const [chartMetric, setChartMetric] = useState<ChartMetric>('tokens')
  const [selectedDay, setSelectedDay] = useState<string | null>(null)
  const { data, error, loading, phase, refresh } = useSummary(range)
  const { data: dailyData, error: dailyError, phase: dailyPhase } = useDaily(range)

  useEffect(() => {
    const timer = setTimeout(() => prefetchRanges(), 800)
    return () => clearTimeout(timer)
  }, [])

  useEffect(() => {
    if (dailyData === null || dailyData.days.length === 0) return
    setSelectedDay((current) => (current === null ? dailyData.days[0].day : current))
  }, [dailyData])

  const totals = data?.totals
  const costIncomplete = data !== null && (data.totals.cost.amount === null || data.totals.cost.unpricedCalls > 0)
  const backfill = data?.backfill

  const metrics = [
    {
      key: 'tokens',
      label: translate('tokens'),
      value: formatCompact(totals?.tokens),
      note: `${formatCompact(totals?.input)} ${translate('input').toLowerCase()} · ${formatCompact(totals?.output)} ${translate('output').toLowerCase()}`,
      title: formatInteger(totals?.tokens),
    },
    {
      key: 'cost',
      label: translate('cost'),
      value: formatCost(totals?.cost),
      note: costIncomplete ? translate('unpriced') : translate('estimateNote'),
      title: totals?.cost.amount === null ? translate('unpricedHint') : undefined,
    },
    {
      key: 'calls',
      label: translate('calls'),
      value: formatInteger(totals?.calls),
      note: `${formatInteger(data?.counts?.sessions)} ${translate('sessions').toLowerCase()}`,
    },
    {
      key: 'cache',
      label: translate('cacheHit'),
      value: formatPercent(totals?.cacheHitRate),
      note: `${formatCompact(totals?.cacheRead)} ${translate('cacheRead').toLowerCase()}`,
    },
  ]

  const tabItems: Array<{ id: PanelTab; label: string }> = [
    { id: 'usage', label: translate('tabUsage') },
    { id: 'accounts', label: translate('tabAccounts') },
    { id: 'export', label: translate('tabExport') },
  ]

  const children: ReactNode[] = [
    h('header', { key: 'head', style: styles.head }, [
      h('div', { key: 'heading' }, [
        h('h1', { key: 'title', style: styles.title }, translate('title')),
        h('p', { key: 'subtitle', style: styles.subtitle }, translate('subtitle')),
      ]),
      h('div', { key: 'side', style: styles.headSide }, [
        h('span', { key: 'pill', style: styles.pill }, translate('badge')),
        tab === 'usage'
          ? h(
              'button',
              { key: 'refresh', type: 'button', onClick: refresh, disabled: loading, style: styles.ghostButton },
              translate('refresh'),
            )
          : null,
      ]),
    ]),
    h(
      'div',
      { key: 'tabs', style: styles.toolbar },
      h(
        'div',
        { key: 'tabgroup', style: styles.segmented, role: 'tablist', 'aria-label': translate('title') },
        tabItems.map((item) =>
          h(
            'button',
            {
              key: item.id,
              type: 'button',
              role: 'tab',
              'aria-selected': tab === item.id,
              onClick: () => setTab(item.id),
              style: tab === item.id ? { ...styles.segment, ...styles.segmentActive } : styles.segment,
            },
            item.label,
          ),
        ),
      ),
    ),
  ]

  if (tab === 'usage') {
    children.push(
      h(
        'div',
        { key: 'toolbar', style: styles.toolbar },
        h(
          'div',
          { key: 'ranges', style: styles.segmented, role: 'group', 'aria-label': translate('title') },
          RANGES.map((value) =>
            h(
              'button',
              {
                key: value,
                type: 'button',
                'aria-pressed': range === value,
                onClick: () => setRange(value),
                style: range === value ? { ...styles.segment, ...styles.segmentActive } : styles.segment,
              },
              rangeLabel(value, translate),
            ),
          ),
        ),
        data === null
          ? null
          : h('span', { key: 'updated', style: styles.cellMuted }, `${translate('updated')} ${formatClock(data.generatedAt)}`),
      ),
    )

    if (error !== null) {
      children.push(
        h('div', { key: 'error', style: styles.noticeError, role: 'alert' }, [
          h('span', { key: 'text' }, `${translate('loadFailed')} · ${error}`),
          h('button', { key: 'retry', type: 'button', onClick: refresh, style: styles.ghostButton }, translate('retry')),
        ]),
      )
    }

    if (data !== null && phase !== 'full' && range !== '1') {
      children.push(
        h('div', { key: 'progressive', style: styles.notice }, translate('progressiveLoading')),
      )
    }

    if (backfill !== undefined && backfill.state === 'running') {
      children.push(
        h(
          'div',
          { key: 'backfill', style: styles.notice },
          `${translate('backfillRunning')} ${formatInteger(backfill.sessions)} / ${formatInteger(backfill.events)}`,
        ),
      )
    } else if (backfill !== undefined && backfill.state === 'error') {
      children.push(h('div', { key: 'backfill', style: styles.notice }, `${translate('backfillError')}: ${backfill.error ?? ''}`))
    }

    if (data === null) {
      children.push(h('p', { key: 'loading', style: styles.hint }, translate('loading')))
    } else if (data.totals.calls === 0 && phase === 'full') {
      children.push(
        h('div', { key: 'empty', style: styles.empty }, [
          h('p', { key: 'title', style: styles.emptyTitle }, translate('empty')),
          h('p', { key: 'hint', style: styles.hint }, translate('emptyHint')),
        ]),
      )
    } else {
      children.push(
        h(
          'div',
          { key: 'metrics', style: styles.metrics },
          metrics.map((metric) =>
            h(Metric, { key: metric.key, label: metric.label, value: metric.value, note: metric.note, title: metric.title }),
          ),
        ),
      )
      if (data.budgets.daily.limit !== null || data.budgets.monthly.limit !== null) {
        children.push(
          h(
            'div',
            { key: 'budgets', style: { width: '100%', maxWidth: '960px', display: 'flex', flexDirection: 'column', gap: '10px' } },
            [
              h(BudgetBar, { key: 'daily', label: translate('budgetDaily'), window: data.budgets.daily, translate }),
              h(BudgetBar, { key: 'monthly', label: translate('budgetMonthly'), window: data.budgets.monthly, translate }),
            ],
          ),
        )
      }
      if (costIncomplete) {
        children.push(
          h(
            'div',
            { key: 'unpriced', style: styles.notice },
            `${translate('unpriced')} (${formatInteger(data.totals.cost.unpricedCalls)}) · ${translate('unpricedHint')}`,
          ),
        )
      }
      children.push(
        h('section', { key: 'providers', style: styles.section }, [
          h('h2', { key: 'title', style: styles.sectionTitle }, translate('byProvider')),
          ...data.byProvider.map((provider) => h(ProviderCard, { key: provider.provider, provider, translate })),
        ]),
      )
      children.push(
        h('section', { key: 'days', style: styles.section }, [
          h(DailyChart, {
            key: 'chart',
            days: dailyData?.days ?? [],
            metric: chartMetric,
            onMetricChange: setChartMetric,
            selectedDay,
            onSelectDay: setSelectedDay,
            phase: dailyPhase,
            translate,
          }),
        ]),
      )
      if (dailyError !== null) {
        children.push(
          h('div', { key: 'daily-error', style: styles.noticeError, role: 'alert' }, `${translate('loadFailed')} · ${dailyError}`),
        )
      }
      const dayDetail = dailyData?.days.find((day) => day.day === selectedDay)
      if (dayDetail !== undefined) {
        children.push(h(DayDetail, { key: 'day-detail', day: dayDetail, translate }))
      }
      children.push(
        h('section', { key: 'sessions', style: styles.section }, [
          h('h2', { key: 'title', style: styles.sectionTitle }, translate('sessions')),
          h(DataTable<SessionUsageView>, {
            key: 'table',
            columns: sessionColumns(translate),
            rows: data.sessions,
            empty: translate('empty'),
            rowKey: (row: SessionUsageView) => row.sessionId,
          }),
        ]),
      )
    }

    if (data !== null) {
      children.push(
        h(
          'p',
          { key: 'footer', style: styles.footer },
          `${translate('sourceNote')} · ${translate('estimateNote')} · ${formatInteger(data.counts.samples)} ${translate('records')}`,
        ),
      )
    }
  } else if (tab === 'accounts') {
    children.push(h(AccountsPage, { key: 'accounts', translate, locale: props.locale }))
  } else {
    children.push(h(ExportPage, { key: 'export', translate }))
  }

  return h('div', { style: styles.page }, children)
}
