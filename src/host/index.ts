/**
 * Host half of the token-usage-statistic bundle.
 *
 * Responsibilities:
 *  1. Observe usage samples from committed session events and append them to a
 *     private JSONL ledger.
 *  2. Rebuild the in-memory fold from that ledger at activation, so statistics
 *     survive restarts and HMR reloads.
 *  3. Backfill history from Session persistence, incrementally, in the
 *     background.
 *  4. Serve the panel's read model and the self-contained embed page on exact
 *     HTTP routes.
 */

import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

import Schema from '@deepseek-ai/schemastery'

import { IDLE_BACKFILL, ROUTES, createHttpHandler } from './api.js'
import { AccountRegistry, emptyAccountsPayload } from './accounts/registry.js'
import { budgetState } from './budgets.js'
import { Backfill, type Persistence } from './backfill.js'
import { Collector } from './collector.js'
import { defaultDataFile, resolveConfig } from './config.js'
import { LedgerWriter, loadLedger } from './ledger.js'
import { createPricer } from './pricing.js'
import { SessionNameService, type SessionQueryLike, type WorkspaceLike } from './sessionNames.js'
import { UsageStore } from './store.js'
import type { BackfillStatus } from './types.js'
import type { EventLike } from './usage.js'

/** This bundle's package name, also the patch row id. */
export const PACKAGE = 'token-usage-statistic'

/** Balance-query switches per source; every source participates by default. */
const accountSourcesSchema = Schema.object({
  desktopAccount: Schema.boolean().description('DSH Desktop 已登录账户的余额查询').default(true),
  officialApi: Schema.boolean().description('官方 DeepSeek API Key 的余额查询').default(true),
  providers: Schema.boolean().description('llm-pi-ai 发现的全部提供商余额查询').default(true),
  monitors: Schema.boolean().description('自定义查询接口（monitors）的余额查询').default(true),
})

/**
 * The plugin configuration schema.
 *
 * Declaring `Config` lets the DSH settings UI render these fields and the
 * loader validate the row config at activation. Every field is optional and has
 * a default. The two balance-query switches live under `accounts.sources`
 * (per source class) and `accounts.providers` (per provider id).
 */
export const Config = Schema.object({
  dataFile: Schema.string().description('账本路径；留空使用 $DSH_HOME/token-usage-statistic/usage.jsonl').default(''),
  refreshMs: Schema.number().min(3000).description('面板数据刷新间隔（毫秒）').default(15000),
  sessionLimit: Schema.number().min(1).max(100).description('会话列表条数上限').default(12),
  recentLimit: Schema.number().min(0).max(5000).description('最近会话条数上限').default(200),
  backfill: Schema.boolean().description('启动后后台回填历史用量').default(true),
  modelAliases: Schema.dict(Schema.string()).description('模型别名映射').default({}),
  pricing: Schema.object({
    rules: Schema.array(Schema.any()).description('定价规则').default([]),
    providers: Schema.array(Schema.string()).description('参与计价的提供商 id').default([]),
  }).default({}),
  accounts: Schema.object({
    enabled: Schema.boolean().description('总开关：关闭后后台不查询任何余额（手动刷新仍可用）').default(true),
    refreshMs: Schema.number().min(60000).max(86400000).description('余额查询间隔（毫秒，默认 10 分钟）').default(600000),
    timeoutMs: Schema.number().min(1000).max(60000).description('单次余额查询超时（毫秒）').default(15000),
    sources: accountSourcesSchema.default({}),
    providers: Schema.dict(Schema.boolean())
      .description('按提供商开关：id → 是否查询（缺省=查询），例如 { "moonshot": false }')
      .default({}),
    monitors: Schema.array(Schema.dict(Schema.any()))
      .description('自定义查询接口列表（推荐在配置文件中编辑）')
      .default([]),
  })
    .description('账户余额查询：来源/提供商开关与频率')
    .default({})
    .volatile(),
  budgets: Schema.dict(Schema.any()).description('预算配置（daily/monthly 限额与阈值）').default({}),
}).default({})

/** The minimal Host context this plugin uses. */
interface HostContext {
  effect(callback: () => (() => void) | void): unknown
  on(name: string, listener: (...args: any[]) => void): () => void
  inject(deps: readonly string[], callback: (scope: HostContext) => void): unknown
  get(name: string): unknown
}

/** The Web carrier subset used here. */
interface WebServerLike {
  register(route: { kind: 'exact'; path: string; handler: (request: any, response: any) => void }): () => void
  getOrigin?(): string
}

function warn(...values: unknown[]): void {
  try {
    console.warn(`[${PACKAGE}]`, ...values)
  } catch {
    /* logging must never break a model call */
  }
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/**
 * Run a fire-and-forget background task. A rejection is logged, never left
 * unhandled: an unhandled rejection can terminate the whole host process.
 */
function settle(label: string, task: Promise<unknown> | undefined): void {
  if (task === undefined) return
  void task.catch((error) => warn(`${label} failed:`, describeError(error)))
}

/** Write a small activation receipt beside the ledger. */
function createActivationRecorder(dataFile: string): (patch: Record<string, unknown>) => Promise<void> {
  const file = path.join(path.dirname(dataFile), 'activation.json')
  return async (patch) => {
    try {
      await mkdir(path.dirname(file), { recursive: true })
      await writeFile(file, `${JSON.stringify({ at: Date.now(), dataFile, ...patch }, null, 2)}\n`, 'utf8')
    } catch (error) {
      warn('activation receipt could not be written:', describeError(error))
    }
  }
}

/** Activate the plugin. */
export async function apply(ctx: HostContext, config?: unknown): Promise<void> {
  const settings = resolveConfig(config)
  const dataFile = settings.dataFile || defaultDataFile()
  const recordActivation = createActivationRecorder(dataFile)

  const pricer = createPricer(
    {
      rules: settings.pricingRules,
      aliases: settings.modelAliases,
      providers: settings.pricedProviders,
    },
    (message) => warn(message),
  )
  const store = new UsageStore({ pricer, recentLimit: settings.recentLimit })
  const ledger = new LedgerWriter(dataFile, { onError: (error) => warn('ledger append failed:', describeError(error)) })
  const collector = new Collector()
  const sessionNames = new SessionNameService({ log: (message) => warn(message) })
  let backfill: Backfill | undefined
  let registry: AccountRegistry | undefined

  try {
    const loaded = await loadLedger(dataFile)
    store.applyAll(loaded.records)
    const diagnostics = store.diagnostics()
    if (loaded.skipped > 0) warn(`ignored ${loaded.skipped} unreadable ledger line(s) in ${dataFile}`)
    if (diagnostics.skipped > 0) warn(`ignored ${diagnostics.skipped} invalid ledger record(s)`)
  } catch (error) {
    warn('ledger could not be read, starting from an empty fold:', describeError(error))
  }

  /** Ingest one event from either the live feed or the historical scan. */
  const ingest = (session: { id?: string } | undefined, event: EventLike | undefined): void => {
    const collected = collector.observe(session, event)
    if (collected === null) return
    if (!store.apply(collected.sample)) return
    settle('ledger append', ledger.append(collected.sample))
  }

  ctx.effect(() => ctx.on('session/event', (session: { id?: string }, event: EventLike) => ingest(session, event)))
  ctx.effect(() => ctx.on('session/disposed', (session: { id?: string }) => collector.forget(session?.id)))
  ctx.effect(() =>
    ctx.on('settings/document-updated', (ns: unknown) => {
      if (ns !== PACKAGE) return
      const next = resolveConfig(config)
      registry?.reconfigure(next.accounts)
    }),
  )
  ctx.effect(() => () => {
    settle('ledger flush', ledger.flush())
  })

  ctx.inject(['webServer'], (scope) => {
    const server = scope.get('webServer') as WebServerLike | undefined
    if (server === undefined || typeof server.register !== 'function') {
      warn('webServer is unavailable; the panel will report HTTP 404')
      return
    }
    const handler = createHttpHandler({
      store,
      backfill: (): BackfillStatus => backfill?.getStatus() ?? IDLE_BACKFILL,
      accounts: () => registry?.snapshot() ?? emptyAccountsPayload(settings.accounts.refreshMs),
      budgets: (now: number) => budgetState(store, settings.budgets, now),
      refreshAccounts: () => {
        settle('account refresh', registry?.refresh())
      },
      refreshMs: settings.refreshMs,
      sessionNames,
    })
    try {
      for (const route of Object.values(ROUTES)) {
        scope.effect(() => server.register({ kind: 'exact', path: route, handler }))
      }
      let origin: string | undefined
      try {
        origin = server.getOrigin?.()
      } catch {
        origin = undefined
      }
      settle('activation receipt', recordActivation({ route: 'registered', origin, paths: Object.values(ROUTES) }))
    } catch (error) {
      warn('web route registration failed:', describeError(error))
      settle('activation receipt', recordActivation({ route: 'failed', error: describeError(error) }))
    }
  })

  ctx.inject(['workspaceRegistry', 'sessionQuery'], (scope) => {
    try {
      sessionNames.setSources({
        workspaceRegistry: scope.get('workspaceRegistry') as { list(): WorkspaceLike[] } | undefined,
        sessionQuery: scope.get('sessionQuery') as SessionQueryLike | undefined,
      })
      settle('session names', sessionNames.refresh(store.sessionIds()))
    } catch (error) {
      warn('workspace/session-name services unavailable:', describeError(error))
    }
  })

  ctx.inject(['settings', 'credentials'], (scope) => {
    registry = new AccountRegistry({
      services: scope,
      dataDir: path.dirname(dataFile),
      config: settings.accounts,
      version: '0.3.0',
      log: (message) => warn(message),
    })
    if (typeof (registry as AccountRegistry & { loadCache?: () => Promise<void> }).loadCache === 'function') {
      settle('account cache', registry.loadCache())
    }
    scope.effect(() => registry?.start() ?? (() => {}))
  })

  if (settings.backfill) {
    ctx.inject(['sessionPersistence'], (scope) => {
      const persistence = scope.get('sessionPersistence') as Persistence | undefined
      if (persistence === undefined) {
        warn('sessionPersistence is unavailable; only live usage will be recorded')
        return
      }
      backfill = new Backfill({
        persistence,
        lastSeqOf: (sessionId) => store.lastSeq(sessionId),
        onEvent: (sessionId, event) => ingest({ id: sessionId }, event),
        log: warn,
      })
      scope.effect(() => {
        const timer = setTimeout(() => {
          settle('backfill', backfill?.run())
        }, 1500)
        return () => clearTimeout(timer)
      })
    })
  }
}
