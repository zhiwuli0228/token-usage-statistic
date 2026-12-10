/**
 * The plugin's configuration page inside Plugin Manager.
 *
 * DSH renders a bundle's page with a `plugins.bundle.config` section, and the
 * Client `configForms` service (the config-editor's client face) reads and
 * writes the row config through the profile's patch layer. This module owns
 * that page: account-source switches, per-provider switches and per-monitor
 * switches, all written back through `configForms`.
 *
 * The page is presentation-only: it never queries a provider and never reads
 * the ledger. Each switch writes one config path; the Host reloads the plugin
 * with the new config, which is what makes a disabled source stop being
 * queried.
 */

import type { Translate } from './i18n.js'
import { h, useCallback, useState, useSyncExternalStore } from './react.js'

/** One config-editor operation; mirrors the `configForms.mutate` wire shape. */
export interface ConfigOp {
  op: 'set' | 'unset'
  path: string[]
  value?: unknown
}

/** The snapshot the config editor publishes for one entry. */
export interface ConfigFormSnapshot {
  status: string
  value?: unknown
  writable?: boolean
  revision?: number
}

/** The Client config-editor service subset this page uses. */
export interface ConfigFormStore {
  getSnapshot(): ConfigFormSnapshot
  subscribe(onChange: () => void): () => void
  mutate(ops: ConfigOp[], revision?: number): Promise<boolean>
}

/** The Client config-editor service face. */
export interface ConfigFormsLike {
  get(id: string): ConfigFormStore | undefined
}

/** The config-editor entry id equals the plugin's Loader row id (the patch `id`). */
export const CONFIG_ENTRY_ID = 'token-usage-statistic'

/** Bundle page id used by Plugin Manager for this package. */
export const BUNDLE_KEY = 'token-usage-statistic'

/** One toggle row. */
function ToggleRow(props: {
  label: string
  hint?: string
  checked: boolean
  disabled?: boolean
  onChange: (next: boolean) => void
}) {
  const disabled = props.disabled === true
  return h(
    'div',
    {
      style: {
        display: 'flex',
        alignItems: 'flex-start',
        gap: '12px',
        padding: '10px 0',
        borderBottom: '1px solid var(--dsw-alias-border-l2, rgba(0,0,0,0.08))',
      },
    },
    [
      h(
        'div',
        { key: 'text', style: { flex: '1 1 auto', minWidth: 0, display: 'flex', flexDirection: 'column', gap: '2px' } },
        [
          h('span', { key: 'label', style: { fontSize: '13px', fontWeight: 500 } }, [props.label]),
          ...(props.hint === undefined
            ? []
            : [h('span', { key: 'hint', style: { fontSize: '12px', color: 'var(--dsw-alias-label-tertiary, rgba(0,0,0,0.55))' } }, [props.hint])]),
        ],
      ),
      h(
        'button',
        {
          key: 'switch',
          type: 'button',
          role: 'switch',
          'aria-checked': props.checked,
          'aria-label': props.label,
          disabled,
          onClick: () => {
            if (!disabled) props.onChange(!props.checked)
          },
          style: {
            flex: '0 0 auto',
            width: '36px',
            height: '20px',
            padding: 0,
            borderRadius: '10px',
            border: 'none',
            cursor: disabled ? 'default' : 'pointer',
            opacity: disabled ? 0.5 : 1,
            background: props.checked ? 'var(--dsw-alias-state-business-primary, #4d6bfe)' : 'var(--dsw-alias-border-l2, rgba(0,0,0,0.2))',
            transition: 'background 0.15s ease',
          },
        },
        [
          h('span', {
            key: 'knob',
            style: {
              display: 'block',
              width: '16px',
              height: '16px',
              margin: '2px',
              borderRadius: '50%',
              background: '#fff',
              transform: props.checked ? 'translateX(16px)' : 'translateX(0)',
              transition: 'transform 0.15s ease',
            },
          }),
        ],
      ),
    ],
  )
}

/** Read the accounts object out of a raw config value. */
function readAccounts(value: unknown): Record<string, unknown> | undefined {
  if (value === null || typeof value !== 'object') return undefined
  const accounts = (value as Record<string, unknown>).accounts
  if (accounts === null || typeof accounts !== 'object' || Array.isArray(accounts)) return undefined
  return accounts as Record<string, unknown>
}

/** Source switch keys in display order. */
const SOURCE_ROWS: Array<{ key: 'desktopAccount' | 'officialApi' | 'providers' | 'monitors'; label: string; hint: string }> = [
  { key: 'desktopAccount', label: 'configSourceDesktopAccount', hint: 'configSourceDesktopAccountHint' },
  { key: 'officialApi', label: 'configSourceOfficialApi', hint: 'configSourceOfficialApiHint' },
  { key: 'providers', label: 'configSourceProviders', hint: 'configSourceProvidersHint' },
  { key: 'monitors', label: 'configSourceMonitors', hint: 'configSourceMonitorsHint' },
]

/** Provider ids the balance schemes understand, shown even before discovery. */
const KNOWN_PROVIDERS: Array<{ id: string; label: string }> = [
  { id: 'deepseek', label: 'DeepSeek' },
  { id: 'moonshot', label: 'Moonshot' },
  { id: 'zai', label: 'Z.AI' },
  { id: 'openrouter', label: 'OpenRouter' },
  { id: 'orcarouter', label: 'OrcaRouter' },
]

/** One monitor entry read defensively from the raw config. */
interface MonitorEntry {
  id: string
  enabled: boolean
  displayName: string
}

function readMonitors(value: unknown): MonitorEntry[] {
  if (!Array.isArray(value)) return []
  const result: MonitorEntry[] = []
  for (const raw of value) {
    if (raw === null || typeof raw !== 'object') continue
    const record = raw as Record<string, unknown>
    const id = typeof record.id === 'string' && record.id.length > 0 ? record.id : undefined
    if (id === undefined) continue
    const displayName = typeof record.displayName === 'string' && record.displayName.length > 0 ? record.displayName : id
    result.push({ id, enabled: record.enabled !== false, displayName })
  }
  return result
}

/** The page component; `translate` and the config-editor store arrive via inject. */
export function AccountConfigPage(props: { translate: Translate; settings: ConfigFormStore; view?: string }) {
  const { translate, settings } = props
  const snapshot = useSyncExternalStore(settings.subscribe.bind(settings), () => settings.getSnapshot())
  const [pending, setPending] = useState<'idle' | 'saving' | 'saved' | 'failed' | 'overridden'>('idle')
  const [savedAt, setSavedAt] = useState(0)

  const save = useCallback(
    (ops: ConfigOp[]) => {
      setPending('saving')
      settings.mutate(ops, snapshot.revision).then(
        (ok) => {
          setPending(ok ? 'saved' : 'overridden')
          if (ok) setSavedAt(Date.now())
        },
        () => setPending('failed'),
      )
    },
    [settings, snapshot.revision],
  )

  if (snapshot.status !== 'ready') {
    return h('p', { style: { margin: 0, fontSize: '13px', color: 'var(--dsw-alias-label-tertiary, rgba(0,0,0,0.55))' } }, [
      translate(snapshot.status === 'error' ? 'configSaveFailed' : 'configLoading'),
    ])
  }
  const accounts = readAccounts(snapshot.value)
  if (accounts === undefined || snapshot.writable === false) {
    return h('p', { style: { margin: 0, fontSize: '13px', color: 'var(--dsw-alias-label-tertiary, rgba(0,0,0,0.55))' } }, [
      translate(snapshot.writable === false ? 'configNotWritable' : 'configUnavailable'),
    ])
  }

  const accountsEnabled = accounts.enabled !== false
  const sourcesRaw = accounts.sources !== null && typeof accounts.sources === 'object' && !Array.isArray(accounts.sources)
    ? (accounts.sources as Record<string, unknown>)
    : {}
  const providersRaw = accounts.providers !== null && typeof accounts.providers === 'object' && !Array.isArray(accounts.providers)
    ? (accounts.providers as Record<string, unknown>)
    : {}
  const monitors = readMonitors(accounts.monitors)

  const disabled = pending === 'saving'
  const providerRows: Array<{ id: string; label: string; checked: boolean }> = []
  const seenProviders = new Set<string>()
  for (const known of KNOWN_PROVIDERS) {
    const raw = providersRaw[known.id]
    const checked = raw !== false
    providerRows.push({ id: known.id, label: known.label, checked })
    seenProviders.add(known.id)
  }
  for (const [id, raw] of Object.entries(providersRaw)) {
    if (seenProviders.has(id)) continue
    providerRows.push({ id, label: id, checked: raw !== false })
  }

  const statusLine = pending === 'saving'
    ? translate('configSaving')
    : pending === 'saved'
      ? `${translate('configSaved')}${savedAt > 0 ? ` ${new Date(savedAt).toLocaleTimeString()}` : ''}`
      : pending === 'failed'
        ? translate('configSaveFailed')
        : pending === 'overridden'
          ? translate('configOverridden')
          : ''

  return h('div', { style: { display: 'flex', flexDirection: 'column', gap: '2px', maxWidth: '640px' } }, [
    h('h2', { key: 'title', style: { margin: '0 0 2px', fontSize: '15px', fontWeight: 600 } }, [translate('configTitle')]),
    h('p', { key: 'intro', style: { margin: '0 0 8px', fontSize: '12px', color: 'var(--dsw-alias-label-tertiary, rgba(0,0,0,0.55))' } }, [
      translate('configIntro'),
    ]),
    ...(statusLine === ''
      ? []
      : [h('p', { key: 'status', role: 'status', style: { margin: '0 0 6px', fontSize: '12px', color: 'var(--dsw-alias-state-business-primary, #4d6bfe)' } }, [statusLine])]),
    h(ToggleRow, {
      key: 'accounts-enabled',
      label: translate('configAccountsEnabled'),
      hint: translate('configAccountsEnabledHint'),
      checked: accountsEnabled,
      disabled,
      onChange: (next: boolean) => save([{ op: 'set', path: ['accounts', 'enabled'], value: next }]),
    }),
    ...SOURCE_ROWS.map((row) => {
      const raw = sourcesRaw[row.key]
      const checked = raw !== false
      return h(ToggleRow, {
        key: `source-${row.key}`,
        label: translate(row.label),
        hint: translate(row.hint),
        checked,
        disabled,
        onChange: (next: boolean) =>
          save([{ op: 'set', path: ['accounts', 'sources', row.key], value: next }]),
      })
    }),
    ...(providerRows.length === 0
      ? []
      : [
          h('h3', { key: 'providers-title', style: { margin: '14px 0 0', fontSize: '13px', fontWeight: 600 } }, [translate('configProviderList')]),
          h('p', { key: 'providers-hint', style: { margin: '0 0 2px', fontSize: '12px', color: 'var(--dsw-alias-label-tertiary, rgba(0,0,0,0.55))' } }, [
            translate('configProviderListHint'),
          ]),
          ...providerRows.map((row) =>
            h(ToggleRow, {
              key: `provider-${row.id}`,
              label: row.label,
              checked: row.checked,
              disabled,
              onChange: (next: boolean) =>
                save([{ op: 'set', path: ['accounts', 'providers', row.id], value: next }]),
            }),
          ),
        ]),
    ...(monitors.length === 0
      ? []
      : [
          h('h3', { key: 'monitors-title', style: { margin: '14px 0 0', fontSize: '13px', fontWeight: 600 } }, [translate('configMonitorList')]),
          h('p', { key: 'monitors-hint', style: { margin: '0 0 2px', fontSize: '12px', color: 'var(--dsw-alias-label-tertiary, rgba(0,0,0,0.55))' } }, [
            translate('configMonitorListHint'),
          ]),
          ...monitors.map((monitor, index) =>
            h(ToggleRow, {
              key: `monitor-${monitor.id}`,
              label: monitor.displayName,
              checked: monitor.enabled,
              disabled,
              onChange: (next: boolean) =>
                save([{ op: 'set', path: ['accounts', 'monitors', String(index), 'enabled'], value: next }]),
            }),
          ),
        ]),
  ])
}

/** Register the Plugin Manager config page; a missing config editor is a soft skip. */
export function registerConfigPage(
  ctx: { slots: { inject(key: string, callback: () => unknown): unknown; register(options: Record<string, unknown>, component: (props?: Record<string, unknown>) => unknown): unknown }; get?: (name: string) => unknown },
  translate: Translate,
): void {
  const configForms = (ctx.get === undefined ? undefined : ctx.get('configForms')) as ConfigFormsLike | undefined
  const settings = configForms?.get(CONFIG_ENTRY_ID)
  if (settings === undefined) return
  ctx.slots.inject('plugins.bundle.config', () =>
    ctx.slots.register(
      { name: 'plugins.bundle.config', key: BUNDLE_KEY, locale: 'token-usage-statistic' },
      (props) => h(AccountConfigPage, { translate, settings, ...(props ?? {}) }),
    ),
  )
}
