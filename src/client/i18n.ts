/**
 * Client locale dictionaries and installation.
 *
 * UI text is registered in the Client locale service under this package's own
 * namespace, so the panel follows the shell's active language. The `locale/*.json`
 * files at the package root are separate: those feed Plugin Manager metadata.
 */

export const NS = 'token-usage-statistic'

export type Translate = (key: string) => string

const EN: Record<string, string> = {
  title: 'Token usage',
  subtitle: 'Every model call recorded in this Harness, aggregated by provider, model, day and session.',
  badge: 'local',
  tabUsage: 'Usage',
  tabAccounts: 'Accounts',
  tabExport: 'Export',
  rangeToday: 'Today',
  range7: '7 days',
  range30: '30 days',
  rangeAll: 'All time',
  tokens: 'Tokens',
  cost: 'Est. cost',
  calls: 'Calls',
  cacheHit: 'Cache hit',
  cacheRead: 'Cache read',
  cacheWrite: 'Cache write',
  input: 'Input',
  output: 'Output',
  total: 'Total',
  byProvider: 'By provider and model',
  byDay: 'By day',
  sessions: 'Sessions',
  model: 'Model',
  provider: 'Provider',
  day: 'Day',
  session: 'Session',
  lastUsed: 'Last used',
  empty: 'No model calls recorded yet',
  emptyHint: 'Usage is collected from committed assistant messages. Send a message, then refresh this panel.',
  loading: 'Loading statistics…',
  loadFailed: 'Could not load statistics',
  retry: 'Retry',
  refresh: 'Refresh',
  updated: 'Updated',
  records: 'samples',
  unpriced: 'Some calls have no price',
  unpricedHint: 'They are counted in tokens but excluded from the cost estimate.',
  backfillRunning: 'Scanning historical sessions…',
  backfillDone: 'History scan finished',
  backfillError: 'History scan stopped',
  sourceNote: 'Source: provider-reported usage in committed session events. Data stays on this machine.',
  estimateNote: 'Cost is an estimate: each sample is priced with the rule effective at its event time.',
  budgetDaily: 'Today',
  budgetMonthly: 'This month',
  budgetIncomplete: 'cost incomplete',
  budgetNoLimit: 'No limit',
  accountsEmpty: 'No account sources detected. Sign in to DeepSeek or configure an llm-pi-ai provider.',
  accountsRefresh: 'Refresh accounts',
  accountsUpdated: 'Accounts updated',
  accountsLoading: 'Loading accounts…',
  accountsError: 'Account query failed',
  accountsNote: 'Balances are queried by the Host only; credentials never reach this page.',
  accountsBalance: 'Balance',
  accountsUsed: 'Used',
  accountsLimit: 'Limit',
  accountsGranted: 'Granted',
  accountsToppedUp: 'Topped up',
  accountsPlan: 'Plan',
  accountsNoQuota: 'No quota windows reported',
  accountsStatusOk: 'live',
  accountsStatusUnconfigured: 'not signed in',
  accountsStatusUnsupported: 'no public interface',
  accountsStatusError: 'query failed',
  accountsStale: 'stale',
  accountsWindowRemaining: 'left',
  accountsSignInHint: 'Sign in to the DeepSeek account in DSH, or set the provider credential, then refresh.',
  exportTitle: 'Export',
  exportNote: 'Secret-free exports: tokens, estimates, budgets and account status only. No prompts, replies or credentials.',
  exportDaily: 'Daily CSV',
  exportDailyHint: 'One row per day, provider and model.',
  exportSessions: 'Sessions CSV',
  exportSessionsHint: 'One row per session with its providers and models.',
  exportJson: 'Versioned JSON',
  exportJsonHint: 'Usage, budgets and account snapshots in one document.',
  chartTitle: 'Daily usage',
  chartMetricTokens: 'Tokens',
  chartMetricCalls: 'Calls',
  chartMetricCost: 'Cost',
  chartHint: 'Click a bar to view the details for that day.',
  chartCurrent: 'Metric',
  progressiveLoading: 'Showing partial data; loading the rest of the range…',
  chartEmpty: 'No daily usage to chart yet.',
  dayDetailTitle: 'Details for {{day}}',
  dayDetailSessions: 'Sessions',
  dayDetailModels: 'Models',
  configTitle: 'Account & balance queries',
  configIntro: 'Choose which sources the plugin queries for balances and quota. Every source is on by default; turning a switch off stops the query and hides that account from the Accounts tab.',
  configAccountsEnabled: 'Account & balance queries',
  configAccountsEnabledHint: 'When off, the background refresh never queries any account.',
  configSourceDesktopAccount: 'Desktop account',
  configSourceDesktopAccountHint: 'The signed-in DeepSeek account in DSH.',
  configSourceOfficialApi: 'Official DeepSeek API',
  configSourceOfficialApiHint: 'Balance through the DEEPSEEK_API_KEY route.',
  configSourceProviders: 'LLM providers (llm-pi-ai)',
  configSourceProvidersHint: 'Every provider profile discovered from llm-pi-ai.',
  configSourceMonitors: 'Custom monitors',
  configSourceMonitorsHint: 'Explicitly configured account monitors.',
  configProviderList: 'Provider profiles',
  configProviderListHint: 'Per-provider switches: off hides that provider from the Accounts tab and stops its balance query.',
  configMonitorList: 'Custom monitors',
  configMonitorListHint: 'Each explicitly configured monitor can be turned off on its own.',
  configLoading: 'Loading configuration…',
  configUnavailable: 'This environment cannot edit this plugin\u2019s configuration here. Edit the profile config file instead.',
  configNotWritable: 'Configuration is read-only here.',
  configSaving: 'Saving…',
  configSaved: 'Saved',
  configSaveFailed: 'Could not save the change',
  configOverridden: 'A higher-priority configuration overrides this change',
}

const ZH: Record<string, string> = {
  title: '模型用量统计',
  subtitle: '记录本机 Harness 中每次模型调用，按提供方、模型、日期和会话汇总。',
  badge: '本地',
  tabUsage: '用量',
  tabAccounts: '账户',
  tabExport: '导出',
  rangeToday: '今日',
  range7: '近 7 天',
  range30: '近 30 天',
  rangeAll: '全部',
  tokens: 'Tokens',
  cost: '预估费用',
  calls: '调用次数',
  cacheHit: '缓存命中',
  cacheRead: '缓存命中量',
  cacheWrite: '缓存写入量',
  input: '输入',
  output: '输出',
  total: '合计',
  byProvider: '按提供方与模型',
  byDay: '按日期',
  sessions: '会话',
  model: '模型',
  provider: '提供方',
  day: '日期',
  session: '会话',
  lastUsed: '最近使用',
  empty: '还没有记录到模型调用',
  emptyHint: '用量来自已提交的助手消息；发送一条消息后刷新本面板即可看到数据。',
  loading: '正在加载统计数据…',
  loadFailed: '统计数据加载失败',
  retry: '重试',
  refresh: '刷新',
  updated: '更新于',
  records: '条样本',
  unpriced: '部分调用没有单价',
  unpricedHint: '它们计入 token 总数，但不计入费用估算。',
  backfillRunning: '正在回填历史会话…',
  backfillDone: '历史回填完成',
  backfillError: '历史回填中止',
  sourceNote: '数据来源：会话事件中 provider 上报的用量，仅保存在本机。',
  estimateNote: '费用是估算值：每个样本按事件发生时生效的价格规则计价。',
  budgetDaily: '今日',
  budgetMonthly: '本月',
  budgetIncomplete: '费用不完整',
  budgetNoLimit: '未设置上限',
  accountsEmpty: '没有发现可查询的账户来源。请登录 DeepSeek 账户，或配置 llm-pi-ai 提供方。',
  accountsRefresh: '刷新账户',
  accountsUpdated: '账户更新于',
  accountsLoading: '正在加载账户…',
  accountsError: '账户查询失败',
  accountsNote: '余额只由 Host 查询，凭据不会进入本页面。',
  accountsBalance: '余额',
  accountsUsed: '已用',
  accountsLimit: '上限',
  accountsGranted: '赠送',
  accountsToppedUp: '充值',
  accountsPlan: '套餐',
  accountsNoQuota: '未返回额度窗口',
  accountsStatusOk: '正常',
  accountsStatusUnconfigured: '未登录/未配置',
  accountsStatusUnsupported: '无公开接口',
  accountsStatusError: '查询失败',
  accountsStale: '旧数据',
  accountsWindowRemaining: '剩余',
  accountsSignInHint: '在 DSH 中登录 DeepSeek 账户，或配置提供方凭据后刷新。',
  exportTitle: '导出',
  exportNote: '无凭据导出：仅包含 token、费用估算、预算与账户状态，不含提示词、回复或凭据。',
  exportDaily: '按日 CSV',
  exportDailyHint: '每行对应一个日期、提供方与模型。',
  exportSessions: '会话 CSV',
  exportSessionsHint: '每行一个会话及其提供方与模型。',
  exportJson: '版本化 JSON',
  exportJsonHint: '用量、预算与账户快照合成一份文档。',
  chartTitle: '每日用量',
  chartMetricTokens: 'Tokens',
  chartMetricCalls: '调用次数',
  chartMetricCost: '预估费用',
  chartHint: '点击柱状图查看当天的详情。',
  chartCurrent: '当前指标',
  progressiveLoading: '已先显示部分数据，正在回刷其余区间…',
  chartEmpty: '尚无每日用量数据。',
  dayDetailTitle: '{{day}} 详情',
  dayDetailSessions: '会话',
  dayDetailModels: '模型',
  configTitle: '账户与额度查询',
  configIntro: '选择插件查询哪些来源的余额与额度。默认全部开启；关闭某个开关后不再查询该来源，账户页也不再显示对应账户。',
  configAccountsEnabled: '账户与额度查询',
  configAccountsEnabledHint: '关闭后后台不再查询任何账户。',
  configSourceDesktopAccount: '桌面账户',
  configSourceDesktopAccountHint: 'DSH 中已登录的 DeepSeek 账户。',
  configSourceOfficialApi: '官方 DeepSeek API',
  configSourceOfficialApiHint: '通过 DEEPSEEK_API_KEY 查询余额。',
  configSourceProviders: 'LLM 提供方（llm-pi-ai）',
  configSourceProvidersHint: 'llm-pi-ai 中发现的每个提供方配置。',
  configSourceMonitors: '自定义监控',
  configSourceMonitorsHint: '显式配置的账户监控。',
  configProviderList: '提供方开关',
  configProviderListHint: '按提供方开关：关闭后该提供方不再查询余额，也不在账户页显示。',
  configMonitorList: '监控开关',
  configMonitorListHint: '每个显式配置的监控可单独关闭。',
  configLoading: '正在加载配置…',
  configUnavailable: '当前环境不支持在此编辑配置，请在配置文件中修改。',
  configNotWritable: '此处配置为只读。',
  configSaving: '保存中…',
  configSaved: '已保存',
  configSaveFailed: '保存失败',
  configOverridden: '该改动被更高优先级的配置覆盖',
}

/** The locale service subset this plugin uses. */
export interface LocaleLike {
  register(namespace: string, locale: string, dictionary: Record<string, string>): () => void
  bind(namespace: string): Translate
  getLocale(): { active: string }
  getSnapshot(): { revision: number }
  subscribe(onChange: () => void): () => void
}

export interface LocaleInstallation {
  translate: Translate
  dispose(): void
}

/** Fallback translator used when the locale service refuses registration. */
export function fallbackTranslate(locale: LocaleLike): Translate {
  return (key) => {
    let active = 'en'
    try {
      active = locale.getLocale().active ?? 'en'
    } catch {
      /* keep English */
    }
    const dictionary = active.toLowerCase().startsWith('zh') ? ZH : EN
    return dictionary[key] ?? EN[key] ?? key
  }
}

/**
 * Register this package's dictionaries and return a translate function.
 *
 * Both shipped locales are registered, plus their regional spellings so a
 * locale id like `zh-CN` still resolves through the fallback chain.
 */
export function installLocale(locale: LocaleLike, warn: (message: string) => void = () => {}): LocaleInstallation {
  const disposers: Array<() => void> = []
  const register = (id: string, dictionary: Record<string, string>): void => {
    try {
      disposers.push(locale.register(NS, id, dictionary))
    } catch (error) {
      warn(`locale registration failed for ${id}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  register('en', EN)
  register('zh', ZH)
  register('en-US', EN)
  register('zh-CN', ZH)

  if (disposers.length === 0) return { translate: fallbackTranslate(locale), dispose: () => {} }
  let translate: Translate
  try {
    translate = locale.bind(NS)
  } catch {
    translate = fallbackTranslate(locale)
  }
  return {
    translate,
    dispose: () => {
      for (const dispose of disposers) {
        try {
          dispose()
        } catch {
          /* a doubled disposer must not break unload */
        }
      }
    },
  }
}
