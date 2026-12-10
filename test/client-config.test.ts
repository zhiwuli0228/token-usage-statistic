import { describe, expect, it } from 'vitest'

import { AccountConfigPage, type ConfigFormStore, type ConfigOp } from '../src/client/config.js'
import { bindReact, h, type ReactApi } from '../src/client/react.js'

const translate = (key: string): string => `t:${key}`

const fakeReact = {
  createElement(type: unknown, props: unknown, ...children: unknown[]) {
    return { type, props: (props ?? {}) as Record<string, unknown>, children }
  },
  useState<T>(initial: T | (() => T)): [T, (value: T | ((previous: T) => T)) => void] {
    return [typeof initial === 'function' ? (initial as () => T)() : initial, () => {}]
  },
  useRef<T>(initial: T): { current: T } {
    return { current: initial }
  },
  useEffect() {},
  useCallback<T extends (...args: never[]) => unknown>(callback: T): T {
    return callback
  },
  useSyncExternalStore<T>(_subscribe: unknown, getSnapshot: () => T): T {
    return getSnapshot()
  },
} as unknown as ReactApi

bindReact(fakeReact)

interface FakeStore extends ConfigFormStore {
  calls: Array<{ ops: ConfigOp[]; revision?: number }>
}

function makeStore(value: unknown, options: { writable?: boolean; revision?: number; status?: string } = {}): FakeStore {
  const calls: Array<{ ops: ConfigOp[]; revision?: number }> = []
  const store: FakeStore = {
    getSnapshot: () => ({
      status: options.status ?? 'ready',
      value,
      writable: options.writable ?? true,
      revision: options.revision ?? 7,
    }),
    subscribe: () => () => {},
    mutate: async (ops: ConfigOp[], revision?: number) => {
      calls.push({ ops, revision })
      return true
    },
    calls,
  }
  return store
}

/** Flatten a fake-React tree into host elements and rendered components. */
function flatten(node: unknown): unknown[] {
  if (Array.isArray(node)) return node.flatMap(flatten)
  if (node === null || typeof node !== 'object') return [node]
  const record = node as { type?: unknown; props?: Record<string, unknown>; children?: unknown }
  if (typeof record.type === 'string') return [record, ...flatten(record.children ?? [])]
  if (typeof record.type === 'function') {
    const rendered = (record.type as (props: Record<string, unknown>) => unknown)(record.props ?? {})
    return flatten(rendered)
  }
  return [record]
}

interface SwitchView {
  checked: boolean
  disabled?: boolean
  label?: string
  onClick: () => void
}

function findSwitches(tree: unknown): SwitchView[] {
  const switches: SwitchView[] = []
  for (const node of flatten(tree)) {
    if (node === null || typeof node !== 'object') continue
    const element = node as { props?: Record<string, unknown> }
    const props = element.props
    if (props === undefined || props.role !== 'switch') continue
    switches.push({
      checked: props['aria-checked'] === true,
      disabled: props.disabled === true,
      label: typeof props['aria-label'] === 'string' ? (props['aria-label'] as string) : undefined,
      onClick: () => (props.onClick as () => void)(),
    })
  }
  return switches
}

function renderPage(settings: ConfigFormStore): unknown {
  const element = h(AccountConfigPage, { translate, settings, view: 'page' })
  const render = element.type as (props: Record<string, unknown>) => unknown
  return render((element.props ?? {}) as Record<string, unknown>)
}

const DEFAULT_VALUE = {
  accounts: {
    enabled: true,
    sources: {},
    providers: {},
    monitors: [],
  },
}

describe('account config page', () => {
  it('renders every source switch plus known providers with defaults on', () => {
    const store = makeStore(DEFAULT_VALUE)
    const tree = renderPage(store)
    const switches = findSwitches(tree)
    // master + 4 sources + 5 known providers
    expect(switches.length).toBe(10)
    expect(switches.every((entry) => entry.checked)).toBe(true)
  })

  it('reflects an explicitly disabled source', () => {
    const store = makeStore({
      accounts: { enabled: true, sources: { officialApi: false }, providers: {}, monitors: [] },
    })
    const switches = findSwitches(renderPage(store))
    const official = switches.find((entry) => entry.label === 't:configSourceOfficialApi')
    expect(official?.checked).toBe(false)
  })

  it('writes a source switch through the config editor with the current revision', async () => {
    const store = makeStore(DEFAULT_VALUE, { revision: 12 })
    const switches = findSwitches(renderPage(store))
    const official = switches.find((entry) => entry.label === 't:configSourceOfficialApi')!
    official.onClick()
    expect(store.calls).toHaveLength(1)
    expect(store.calls[0]?.revision).toBe(12)
    expect(store.calls[0]?.ops).toEqual([{ op: 'set', path: ['accounts', 'sources', 'officialApi'], value: false }])
  })

  it('writes the master switch to accounts.enabled', async () => {
    const store = makeStore(DEFAULT_VALUE)
    const switches = findSwitches(renderPage(store))
    const master = switches.find((entry) => entry.label === 't:configAccountsEnabled')!
    master.onClick()
    expect(store.calls[0]?.ops).toEqual([{ op: 'set', path: ['accounts', 'enabled'], value: false }])
  })

  it('writes a per-provider switch with the provider id', async () => {
    const store = makeStore(DEFAULT_VALUE)
    const switches = findSwitches(renderPage(store))
    const zai = switches.find((entry) => entry.label === 'Z.AI')!
    zai.onClick()
    expect(store.calls[0]?.ops).toEqual([{ op: 'set', path: ['accounts', 'providers', 'zai'], value: false }])
  })

  it('lists extra configured providers beyond the known schemes', () => {
    const store = makeStore({
      accounts: { enabled: true, sources: {}, providers: { 'my-provider': true, zai: false }, monitors: [] },
    })
    const switches = findSwitches(renderPage(store))
    expect(switches.some((entry) => entry.label === 'my-provider')).toBe(true)
    expect(switches.find((entry) => entry.label === 'Z.AI')?.checked).toBe(false)
  })

  it('renders one switch per configured monitor and writes its enabled field', async () => {
    const store = makeStore({
      accounts: {
        enabled: true,
        sources: {},
        providers: {},
        monitors: [
          { id: 'watcher', displayName: 'Watcher', enabled: true },
          { id: 'sidecar', enabled: false },
        ],
      },
    })
    const switches = findSwitches(renderPage(store))
    const watcher = switches.find((entry) => entry.label === 'Watcher')!
    const sidecar = switches.find((entry) => entry.label === 'sidecar')!
    expect(watcher.checked).toBe(true)
    expect(sidecar.checked).toBe(false)
    watcher.onClick()
    expect(store.calls[0]?.ops).toEqual([{ op: 'set', path: ['accounts', 'monitors', '0', 'enabled'], value: false }])
  })

  it('shows a loading line before the config is ready', () => {
    const store = makeStore(DEFAULT_VALUE, { status: 'loading' })
    const text = flatten(renderPage(store)).filter((entry) => entry === 't:configLoading')
    expect(text.length).toBeGreaterThan(0)
  })

  it('explains a read-only config', () => {
    const store = makeStore(DEFAULT_VALUE, { writable: false })
    expect(flatten(renderPage(store))).toContain('t:configNotWritable')
  })

  it('explains a missing accounts section', () => {
    const store = makeStore({ someOther: 1 }, { writable: true })
    expect(flatten(renderPage(store))).toContain('t:configUnavailable')
  })
})
