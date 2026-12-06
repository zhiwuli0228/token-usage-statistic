/**
 * The self-contained embed panel.
 *
 * External dashboards (for example PluginHub) cannot mount the DSH React
 * client, so this route serves one standalone HTML document: inline CSS, inline
 * script, and no network dependency beyond this plugin's own JSON routes. Every
 * value interpolated into `innerHTML` goes through `esc()` first.
 */

/** Standalone dashboard page served at `ROUTES.panel`. */
export const PANEL_HTML: string = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<title>Token 用量统计</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body {
    background: #0f0f1a;
    color: #e5e7eb;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif;
    font-size: 14px;
    line-height: 1.5;
    min-height: 100vh;
  }
  .page { max-width: 1080px; margin: 0 auto; padding: 20px 18px 28px; }
  .top { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; margin-bottom: 16px; }
  .top-right { display: flex; flex-direction: column; align-items: flex-end; gap: 8px; }
  h1 { font-size: 20px; margin: 0 0 4px; color: #ffffff; }
  .sub { margin: 0; color: #6b7280; font-size: 12px; }
  .range { margin: 0; color: #9ca3af; font-size: 12px; }
  .range span { color: #60a5fa; font-variant-numeric: tabular-nums; }
  button {
    background: #1a1a2e;
    border: 1px solid #2a2a4a;
    color: #e5e7eb;
    border-radius: 8px;
    padding: 7px 16px;
    font: inherit;
    font-size: 13px;
    cursor: pointer;
    transition: border-color 120ms ease, color 120ms ease;
  }
  button:hover:not(:disabled) { border-color: #60a5fa; color: #60a5fa; }
  button:disabled { opacity: 0.5; cursor: default; }
  .cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(155px, 1fr)); gap: 12px; margin-bottom: 12px; }
  .card {
    background: #1a1a2e;
    border: 1px solid #2a2a4a;
    border-radius: 10px;
    padding: 12px 14px;
    min-width: 0;
  }
  .label { color: #9ca3af; font-size: 12px; margin-bottom: 6px; }
  .value {
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace;
    font-size: clamp(14px, 1.15vw, 20px);
    font-weight: 600;
    color: #f9fafb;
    font-variant-numeric: tabular-nums;
    /* Keep a 9-digit number readable on one line; only break as a last resort. */
    white-space: nowrap;
    overflow-wrap: normal;
    word-break: normal;
  }
  .value.big { font-size: 30px; color: #60a5fa; }
  .section { margin-top: 12px; }
  .section h2 { font-size: 14px; margin: 0 0 10px; color: #e5e7eb; font-weight: 600; }
  .cost-head { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; }
  .note { color: #9ca3af; font-size: 12px; text-align: right; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  thead th {
    text-align: left;
    color: #9ca3af;
    font-weight: 500;
    padding: 8px 10px;
    border-bottom: 1px solid #2a2a4a;
    white-space: nowrap;
  }
  tbody td { padding: 8px 10px; border-bottom: 1px solid rgba(42, 42, 74, 0.6); }
  tbody tr:last-child td { border-bottom: none; }
  td.num, th.num {
    text-align: right;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace;
    font-variant-numeric: tabular-nums;
  }
  td.name { color: #e5e7eb; font-weight: 500; }
  .empty { text-align: center; color: #6b7280; padding: 18px 10px; }
  .error {
    background: rgba(127, 29, 29, 0.35);
    border: 1px solid #b91c1c;
    color: #fca5a5;
    border-radius: 8px;
    padding: 10px 12px;
    margin-bottom: 12px;
    font-size: 13px;
  }
  footer { margin-top: 18px; color: #6b7280; font-size: 11px; text-align: right; }
  @media (max-width: 640px) {
    .page { padding: 14px 12px; }
    .top { flex-direction: column; }
    .top-right { align-items: flex-start; }
    .note { text-align: left; }
  }
</style>
</head>
<body>
<main class="page">
  <header class="top">
    <div>
      <h1>Token 用量统计</h1>
      <p class="sub">本机模型调用汇总</p>
    </div>
    <div class="top-right">
      <p class="range">统计区间：<span id="range">—</span></p>
      <button id="refresh" type="button">刷新</button>
    </div>
  </header>

  <div id="error" class="error" role="alert" hidden></div>

  <section class="cards" aria-label="核心指标">
    <article class="card"><div class="label">总 Tokens</div><div class="value" id="total-tokens">—</div></article>
    <article class="card"><div class="label">调用次数</div><div class="value" id="total-calls">—</div></article>
    <article class="card"><div class="label">输入 Tokens</div><div class="value" id="input-tokens">—</div></article>
    <article class="card"><div class="label">输出 Tokens</div><div class="value" id="output-tokens">—</div></article>
    <article class="card"><div class="label">缓存读取</div><div class="value" id="cache-read">—</div></article>
    <article class="card"><div class="label">缓存命中率</div><div class="value" id="cache-hit-rate">—</div></article>
  </section>

  <section class="card" aria-label="估算费用">
    <div class="cost-head">
      <div class="label">估算费用</div>
      <div class="note" id="cost-note">—</div>
    </div>
    <div class="value big" id="cost-amount">—</div>
  </section>

  <section class="card section" aria-label="按 Provider">
    <h2>按 Provider</h2>
    <table>
      <thead>
        <tr>
          <th>Provider</th>
          <th class="num">calls</th>
          <th class="num">tokens</th>
          <th class="num">input</th>
          <th class="num">output</th>
          <th class="num">cacheHitRate</th>
        </tr>
      </thead>
      <tbody id="provider-rows">
        <tr><td colspan="6" class="empty">加载中…</td></tr>
      </tbody>
    </table>
  </section>

  <section class="card section" aria-label="按日">
    <h2>按日</h2>
    <table>
      <thead>
        <tr>
          <th>day</th>
          <th class="num">tokens</th>
          <th class="num">calls</th>
        </tr>
      </thead>
      <tbody id="daily-rows">
        <tr><td colspan="3" class="empty">加载中…</td></tr>
      </tbody>
    </table>
  </section>

  <footer>数据每 15 秒刷新 · 页面不可见时暂停 · 仅本机回环可读</footer>
</main>
<script>
(function () {
  'use strict'

  var SUMMARY_URL = '/token-usage-statistic/api/summary?days=7'
  var DAILY_URL = '/token-usage-statistic/api/daily?days=7'
  var BASE_MS = 15000
  var MAX_MS = 5 * 60 * 1000
  var busy = false
  var failures = 0
  var timer = null

  /** Escape one value before it reaches innerHTML. */
  function esc(value) {
    return String(value === null || value === undefined ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;')
  }

  /** Grouped integer using a fixed locale so the page never depends on host settings. */
  function num(value) {
    var parsed = typeof value === 'number' ? value : Number(value)
    if (!isFinite(parsed)) return '0'
    return parsed.toLocaleString('en-US')
  }

  /** Cache hit rate as a percentage, or an em dash when unknown. */
  function pct(value) {
    if (typeof value !== 'number' || !isFinite(value)) return '—'
    return value.toFixed(1) + '%'
  }

  /** A cost render as money; a null amount is explicitly unpriced. */
  function money(cost) {
    if (!cost || typeof cost.amount !== 'number' || !isFinite(cost.amount)) return '未定价'
    var amount = cost.amount.toLocaleString('en-US', { maximumFractionDigits: 4 })
    return cost.currency ? amount + ' ' + cost.currency : amount
  }

  /** Write a text node. textContent never parses HTML, so no escaping is needed. */
  function setText(id, value) {
    var node = document.getElementById(id)
    if (node) node.textContent = value
  }

  function showError(message) {
    var bar = document.getElementById('error')
    if (!bar) return
    bar.textContent = message
    bar.hidden = false
  }

  function clearError() {
    var bar = document.getElementById('error')
    if (!bar) return
    bar.textContent = ''
    bar.hidden = true
  }

  function messageOf(error) {
    if (error && error.message) return error.message
    return String(error)
  }

  async function getJson(url) {
    var response = await fetch(url, { cache: 'no-store' })
    if (!response.ok) {
      throw new Error(url + ' 返回 HTTP ' + response.status + ' ' + response.statusText)
    }
    return response.json()
  }

  function renderProviders(rows) {
    var target = document.getElementById('provider-rows')
    if (!target) return
    if (!rows || rows.length === 0) {
      target.innerHTML = '<tr><td colspan="6" class="empty">暂无数据</td></tr>'
      return
    }
    target.innerHTML = rows.map(function (row) {
      return '<tr>' +
        '<td class="name">' + esc(row.provider) + '</td>' +
        '<td class="num">' + esc(num(row.calls)) + '</td>' +
        '<td class="num">' + esc(num(row.tokens)) + '</td>' +
        '<td class="num">' + esc(num(row.input)) + '</td>' +
        '<td class="num">' + esc(num(row.output)) + '</td>' +
        '<td class="num">' + esc(pct(row.cacheHitRate)) + '</td>' +
        '</tr>'
    }).join('')
  }

  function renderDaily(payload) {
    var target = document.getElementById('daily-rows')
    if (!target) return
    var rows = payload && payload.days ? payload.days : []
    if (rows.length === 0) {
      target.innerHTML = '<tr><td colspan="3" class="empty">暂无数据</td></tr>'
      return
    }
    target.innerHTML = rows.map(function (row) {
      return '<tr>' +
        '<td class="name">' + esc(row.day) + '</td>' +
        '<td class="num">' + esc(num(row.tokens)) + '</td>' +
        '<td class="num">' + esc(num(row.calls)) + '</td>' +
        '</tr>'
    }).join('')
  }

  function renderSummary(snapshot) {
    var totals = snapshot && snapshot.totals ? snapshot.totals : {}
    var cost = totals.cost ? totals.cost : {}

    setText('total-tokens', num(totals.tokens))
    setText('total-calls', num(totals.calls))
    setText('input-tokens', num(totals.input))
    setText('output-tokens', num(totals.output))
    setText('cache-read', num(totals.cacheRead))
    setText('cache-hit-rate', pct(totals.cacheHitRate))

    if (typeof cost.amount === 'number' && isFinite(cost.amount)) {
      setText('cost-amount', money(cost))
      var note = '已计价 ' + num(cost.pricedCalls) + ' 次调用'
      if (cost.complete === false) note = note + ' · 含未定价调用'
      if (cost.unpricedCalls) note = note + ' · 未定价 ' + num(cost.unpricedCalls) + ' 次'
      setText('cost-note', note)
    } else {
      setText('cost-amount', '未定价')
      var unpricedNote
      if (cost.unpricedCalls) {
        unpricedNote = '有 ' + num(cost.unpricedCalls) + ' 次调用缺少价格规则'
      } else if (cost.pricedCalls) {
        unpricedNote = '存在多种币种，无法汇总'
      } else {
        unpricedNote = '没有可定价的调用'
      }
      setText('cost-note', unpricedNote)
    }

    var range = snapshot && snapshot.range ? snapshot.range : {}
    if (range.from && range.to) {
      setText('range', range.from + ' ~ ' + range.to)
    } else {
      setText('range', '全部时间')
    }

    renderProviders(snapshot && snapshot.byProvider ? snapshot.byProvider : [])
  }

  async function refresh() {
    if (busy) return
    busy = true
    var button = document.getElementById('refresh')
    if (button) button.disabled = true
    clearError()
    var errors = []

    try {
      var summary = await getJson(SUMMARY_URL)
      renderSummary(summary)
    } catch (error) {
      errors.push('用量数据加载失败：' + messageOf(error))
    }

    try {
      var daily = await getJson(DAILY_URL)
      renderDaily(daily)
    } catch (error) {
      errors.push('按日数据加载失败：' + messageOf(error))
    }

    if (errors.length > 0) {
      failures += 1
      showError(errors.join('；'))
    } else {
      failures = 0
    }
    busy = false
    if (button) button.disabled = false
  }

  /** The page is on screen; auto-refresh pauses while it is hidden. */
  function visible() {
    return typeof document.visibilityState !== 'string' || document.visibilityState !== 'hidden'
  }

  /** Next refresh delay: the base interval, doubled per consecutive failure. */
  function pollDelay() {
    if (failures === 0) return BASE_MS
    var steps = Math.min(failures, 5)
    return Math.min(BASE_MS * Math.pow(2, steps), MAX_MS)
  }

  function schedule() {
    if (timer) window.clearTimeout(timer)
    timer = window.setTimeout(function () {
      timer = null
      // Lazy refresh: while the page is hidden no request is made; the timer
      // simply checks again later instead of hammering a failing API.
      if (!visible()) { schedule(); return }
      refresh().then(schedule, schedule)
    }, pollDelay())
  }

  function wake() {
    if (!visible()) return
    if (timer) { window.clearTimeout(timer); timer = null }
    refresh().then(schedule, schedule)
  }

  document.addEventListener('visibilitychange', wake)
  window.addEventListener('focus', wake)

  var button = document.getElementById('refresh')
  if (button) button.addEventListener('click', function () { refresh().then(schedule, schedule) })
  void refresh().then(schedule, schedule)
})()
</script>
</body>
</html>
`
