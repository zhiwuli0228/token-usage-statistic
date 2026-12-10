/**
 * Plugin configuration resolution.
 *
 * The bundle declares no schemastery schema, so every field is optional and
 * malformed values fall back to a safe default instead of failing activation.
 * Unknown keys are ignored.
 */

import os from 'node:os'
import path from 'node:path'

import { DEFAULT_MODEL_ALIASES, DEFAULT_PRICED_PROVIDERS } from './pricing.js'
import {
  DEFAULT_ACCOUNT_SOURCES,
  readMonitors,
  type AccountSourcesConfig,
  type AccountsConfig,
} from './accounts/registry.js'
import { resolveBudgetConfig, type BudgetConfig } from './budgets.js'
import type { PricingRule } from './types.js'

/** Raw config as it arrives from the Loader row. */
export interface PluginConfig {
  dataFile?: unknown
  refreshMs?: unknown
  sessionLimit?: unknown
  recentLimit?: unknown
  backfill?: unknown
  modelAliases?: unknown
  pricing?: unknown
  accounts?: unknown
  budgets?: unknown
}

/**
 * Cross-realm marker shared by the cordis/cosmokit volatile config protocol.
 * Declared with `Symbol.for` so it matches the runtime's own reference even
 * across separate ESM/CJS copies of the shared library.
 */
const VOLATILE_WRITE = Symbol.for('cosmokit.volatile.write')

/** Whether a value is a cordis volatile field reference (has `.get()` and the marker). */
function isVolatileField(value: unknown): value is { get(): unknown } {
  return typeof value === 'object' && value !== null && VOLATILE_WRITE in value
}

/**
 * Unwrap a volatile field reference to its current snapshot. Plain values pass
 * through unchanged, so callers may feed either the raw row config or the
 * running cordis `Config` object.
 */
export function unwrapField<T>(value: T): T {
  return isVolatileField(value) ? (value.get() as T) : value
}

/** Normalized config used by the plugin. */
export interface ResolvedConfig {
  dataFile: string
  refreshMs: number
  sessionLimit: number
  recentLimit: number
  backfill: boolean
  modelAliases: Record<string, string>
  pricingRules: PricingRule[]
  pricedProviders: string[]
  accounts: AccountsConfig
  budgets: BudgetConfig
}

const DEFAULT_REFRESH_MS = 15000
const DEFAULT_SESSION_LIMIT = 12
const DEFAULT_RECENT_LIMIT = 200

/** The plugin's data directory under `$DSH_HOME` (or `~/.dsh`). */
export function dataDirectory(env: Record<string, string | undefined> = process.env, home: string = os.homedir()): string {
  const configured = typeof env.DSH_HOME === 'string' ? env.DSH_HOME.trim() : ''
  const root = configured.length > 0 ? configured : path.join(home, '.dsh')
  return path.join(root, 'token-usage-statistic')
}

/** Default ledger path. */
export function defaultDataFile(env: Record<string, string | undefined> = process.env, home: string = os.homedir()): string {
  return path.join(dataDirectory(env, home), 'usage.jsonl')
}

function stringRecord(value: unknown): Record<string, string> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return {}
  const result: Record<string, string> = {}
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (typeof key === 'string' && key.length > 0 && typeof entry === 'string' && entry.length > 0) result[key] = entry
  }
  return result
}

/** Resolve a raw row config into the values the plugin uses. */
export function resolveConfig(input: unknown): ResolvedConfig {
  const config = input !== null && typeof input === 'object' ? (input as PluginConfig) : {}

  const dataFile = typeof config.dataFile === 'string' && config.dataFile.trim().length > 0 ? config.dataFile.trim() : ''
  const refresh = Number(config.refreshMs)
  const sessions = Number(config.sessionLimit)
  const recent = Number(config.recentLimit)

  const pricing = config.pricing !== null && typeof config.pricing === 'object' ? (config.pricing as Record<string, unknown>) : {}
  const rules = Array.isArray(pricing.rules) ? (pricing.rules as PricingRule[]) : []
  const providers = Array.isArray(pricing.providers)
    ? pricing.providers.filter((entry): entry is string => typeof entry === 'string' && entry.length > 0)
    : []

  const rawAccounts = unwrapField(config.accounts)
  const accountsRaw =
    rawAccounts !== null && typeof rawAccounts === 'object' ? (rawAccounts as Record<string, unknown>) : {}
  const accountRefresh = Number(accountsRaw.refreshMs)
  const accountTimeout = Number(accountsRaw.timeoutMs)
  const sourcesRaw =
    accountsRaw.sources !== null && typeof accountsRaw.sources === 'object' ? (accountsRaw.sources as Record<string, unknown>) : {}
  const providersRaw =
    accountsRaw.providers !== null && typeof accountsRaw.providers === 'object' ? (accountsRaw.providers as Record<string, unknown>) : {}

  return {
    dataFile,
    refreshMs: Number.isFinite(refresh) && refresh >= 3000 ? Math.floor(refresh) : DEFAULT_REFRESH_MS,
    sessionLimit: Number.isFinite(sessions) && sessions > 0 ? Math.min(Math.floor(sessions), 100) : DEFAULT_SESSION_LIMIT,
    recentLimit: Number.isFinite(recent) && recent >= 0 ? Math.min(Math.floor(recent), 5000) : DEFAULT_RECENT_LIMIT,
    backfill: config.backfill === undefined ? true : config.backfill !== false,
    modelAliases: { ...DEFAULT_MODEL_ALIASES, ...stringRecord(config.modelAliases) },
    pricingRules: rules,
    pricedProviders: providers.length > 0 ? providers : [...DEFAULT_PRICED_PROVIDERS],
    accounts: {
      enabled: accountsRaw.enabled === undefined ? true : accountsRaw.enabled !== false,
      refreshMs: Number.isFinite(accountRefresh) && accountRefresh >= 60000 ? Math.min(Math.floor(accountRefresh), 86400000) : 600000,
      timeoutMs: Number.isFinite(accountTimeout) && accountTimeout >= 1000 ? Math.min(Math.floor(accountTimeout), 60000) : 15000,
      monitors: readMonitors(accountsRaw.monitors),
      sources: resolveAccountSources(sourcesRaw),
      providers: resolveProviderSwitches(providersRaw),
    },
    budgets: resolveBudgetConfig(config.budgets),
  }
}

/** Every source participates unless its switch is explicitly `false`. */
function resolveAccountSources(raw: Record<string, unknown>): AccountSourcesConfig {
  return {
    desktopAccount: raw.desktopAccount === undefined ? true : raw.desktopAccount !== false,
    officialApi: raw.officialApi === undefined ? true : raw.officialApi !== false,
    providers: raw.providers === undefined ? true : raw.providers !== false,
    monitors: raw.monitors === undefined ? true : raw.monitors !== false,
  }
}

/** Per-provider switches: only ids explicitly set to `false` are disabled. */
function resolveProviderSwitches(raw: Record<string, unknown>): Record<string, boolean> {
  const result: Record<string, boolean> = {}
  for (const [id, value] of Object.entries(raw)) {
    if (typeof id === 'string' && id.length > 0) result[id] = value !== false
  }
  return result
}
