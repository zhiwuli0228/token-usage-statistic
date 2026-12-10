# Change: 可视化账户来源开关配置页

Date: 2026-12-09
Status: implemented

## 1. Summary

插件在 DSH 的「插件管理 → 模型用量统计」详情页注册了一个可视化配置区块（`plugins.bundle.config` 槽位），用开关切换 `accounts.sources`（桌面账户 / 官方 DeepSeek API / llm-pi-ai 提供方 / 自定义监控）、`accounts.providers`（按提供方 id）与 `accounts.enabled`（总开关）。切换即时写入 profile 配置并**原位生效**——被关闭的来源立刻停止查询、从账户数据中消失，无需重启插件。

## 2. Problem

1.2.0 已支持 `accounts.sources` / `accounts.providers` 配置，但用户只能手改配置文件。用户明确要求「必须支持配置哪些接口需要统计、哪些不统计」的可视化开关（默认全部统计）。

此前调研（2026-12-08/09）确认 DSH 没有通用第三方配置表单：npm 0.2.3-alpha.2 的插件详情页只渲染 README；桌面 app.asar 0.2.2-rc.5 的 plugin-manager 只有 `plugins.bundle.config` 渲染槽（供插件自带 UI），没有 schema→表单的通用渲染器。因此配置界面必须由插件自己实现。

## 3. Approach

**采用 DSH 官方设置表单通道（`configForms` + volatile 配置）**：

- Host `Config` schema 中 `accounts` 子树标记 `.volatile()`（schemastery）。dsh-settings 的 `describe()` 只收录含 volatile 字段的 entry（`volatileForm`），`update/mutate` 只允许写 volatile 路径（`isVolatilePath`）——这是设置界面能读写该 entry 的前提。
- Client 在 `apply()` 里经 `ctx.get('configForms')` 取到本行配置表单（entry id = patch `id`，即 `token-usage-statistic`），订阅快照渲染开关；切换时 `settings.mutate(ops, revision)` 写 `['accounts', …]` 路径。`configForms` 不存在时软跳过，保持原有行为。
- Host 适配 volatile 读取：`resolveConfig` 用 `Symbol.for('cosmokit.volatile.write')` 识别 cordis 的 volatile 字段引用并 `.get()` 解包（纯对象入参不受影响）。
- Host 订阅 `settings/document-updated`（dsh-settings 在每次写后发出）：ns 匹配本插件时重新 `resolveConfig(config)` 并调用新增的 `registry.reconfigure(accounts)`——重算 `disabledIds` 并立即刷新，被关闭的来源不再被查询、也不出现在快照中。

**2026-12-10 跟进：修复配置区块的注册时序**。首次在全新实例上验证时详情页没有配置区块——根因是 `ctx.get('configForms')` 在 client 插件 apply 时返回 `undefined`（settings UI 服务尚未就绪）导致注册被软跳过。修复：client 模块的 `inject` 声明加入 `'configForms'`（cordis 会等该服务出现后再激活模块），注册不再依赖加载顺序。同时更新 `scripts/smoke-client.mjs`、`test/client.test.ts`、`test/client-entry.test.ts` 中对该列表的断言。

**放弃的替代方案**：

- `host.call`（client→host 私有 JSON RPC）：依赖 dsh-cordis-host-runner 的沙箱 `harness.handle`，仅沙箱化插件可用，常规插件不可靠。
- 自定义 HTTP 写端点：违反 AGENTS.md 3.5（路由只读）。
- typert remote：机制复杂且需引入构建期声明，收益不如官方设置通道。

## 4. Affected Modules

- host: `src/host/index.ts`（Config schema `.volatile()`、`settings/document-updated` 订阅）、`src/host/config.ts`（volatile 解包 `unwrapField`）、`src/host/accounts/registry.ts`（`reconfigure`）
- client: `src/client/config.ts`（新增：配置页组件 + `plugins.bundle.config` 注册）、`src/client/plugin.ts`（接线）、`src/client/i18n.ts`（EN/ZH 文案）
- docs: `docs/00-project/current-state.md`、README
- build/release: 无（版本不变）

## 5. Contracts

- ledger: 无
- HTTP route: 无（未新增/修改路由）
- UI state / cache: 插件详情页新增配置区块；账户缓存不受影响
- export format: 无
- privacy: 无（配置页只显示布尔开关与展示名，不含凭据）

## 6. Verification

- [x] `npm run typecheck`
- [x] `npm run test`（169 tests / 17 files，含新增 `reconfigure`、volatile 解包、client-config 用例）
- [x] `npm run build`
- [x] `npm run test:bundle`
- [x] `node tools/check-contract.mjs`
- [x] Web 端手工验证（DSH Web 0.2.3-alpha.2，127.0.0.1:60950，CDP 驱动）：
  - 设置 → 插件管理 → 模型用量统计详情页渲染「账户与额度查询」区块：总开关 + 4 个来源开关 + 5 个提供方开关（DeepSeek/Moonshot/Z.AI/OpenRouter/OrcaRouter），默认全开
  - 点击「官方 DeepSeek API」→ UI 变 false；`~/.dsh/profiles/web/cordis.patch.yml` 写入 `accounts.sources.officialApi`
  - 关闭后 `/token-usage-statistic/api/accounts` 返回的账户列表不再含 `deepseek-api`（host 原位生效）；重新打开后恢复
  - 2026-12-10 在全新实例（含 `inject` 时序修复后的构建）复验通过：10 个开关全开 → 关闭「官方 DeepSeek API」后同源 `/api/accounts` 为 `deepseek-account, qwen-token-plan-cn, huawei, image-router-vision`（无 `deepseek-api`）→ 重新开启后 `deepseek-api` 恢复；`plugins.bundle.config` 槽位查询显示 `token-usage-statistic` occupant `active: true`
- 桌面端：机制核对通过（app.asar 0.2.2-rc.5 的 dsh-settings 含相同的 `volatileForm` / `isVolatilePath` / `settings/document-updated`，且 plugin-manager 的详情页渲染 `plugins.bundle.config` 槽位、`configured` 由该槽注册的 key 决定）；桌面 GUI 因登录凭据无法进入，未做 UI 实测。**桌面端需要完全退出并重新启动应用**后才会加载新的 Host/Client bundle（应用自 12-08 起运行期间一直是旧代码，这是用户「看不到配置界面」的直接原因）。

## 7. Risks and Rollback

- volatile 更新不重启插件，若 host 侧订阅事件缺失（如 dsh-settings 缺席的环境），新开关在下一个刷新周期仍会被读取（`discover()` 每次运行重新 seed `disabledIds`），最坏延迟一个周期。
- `accounts` 子树 volatile 后，配置表单可编辑 `refreshMs` / `timeoutMs` 等字段（它们也在 volatile 子树内）——符合预期，不引入风险。
- 回滚：删除 `registerConfigPage` 注册与 `reconfigure` 订阅即可回到只读配置；配置写入经官方 `configEditor` 通道，无自研持久化。

## 8. Follow-ups

- 桌面端 UI 实测（需要桌面登录凭据可用时）。
- 配置页支持 monitors 列表的增删改（当前只显示各 monitor 的启用开关）。
- 若用户要求，把 `refreshMs` / `timeoutMs` 等数值字段也放入配置页。

## 9. Release

Released as `1.3.0` (2026-12-10) on explicit user instruction.
