# SidePages 1.2 首轮验收

开发版 `1.2.0-dev.0`。本轮按[原规划](sidepages-1.2-plan.md)提供独立 Node 命令。运行方式见[中文指南](check-routes.zh-CN.md)、[英文指南](check-routes.md)和[样例](../examples/route-check.json)。检查器需要单独构建或复制，不会随当前插件 npm 包安装。本报告记录首次本地验收，远端 Linux 结果请查阅对应提交的 GitHub Actions。

## 结论

两套框架都能在构建后发现已声明的旧 SPA 地址被接管。实测中，Router 内点击进入 Settings，刷新后 HTTP 200 显示 Public。检查报告将 `/settings` 标为冲突，列出 308、`/settings/` 及 `settings/index.html`。如提供 `onPagesResolved` 快照，还可定位源文件。对应的根 Hash 首页、动态参数页面、独立 SPA 前缀、现有 public 文件、静态范围和删除后误入 SPA 也有回归断言。

[HTTP 测试](../tests/check.test.mjs)对照同一次构建的 HTML 和入口脚本。[浏览器测试](../tests/check-browser.mjs)另外验证相同 SPA HTML 挂载出错误的路由以及旧 Service Worker 劫持请求。直接访问和刷新均检查 URL、状态及可见内容。覆盖的原有功能没有发现退化。

## 验证“200 错页”

从 React 和 Vue 混合示例读取实际页面，在本地 HTTP 服务故意替换响应。每种情况最终 GET、HEAD 都返回 200。两套框架分别拦截 5/5，命令退出码均为 1。

| 检查地址 | 故障注入 | 有效证据 |
| --- | --- | --- |
| `/dashboard` | 用帮助页替换 SPA 外壳 | 文档和入口脚本不同 |
| `/help?from=app` | 308 保留了查询参数，最终文档被 SPA 替换 | 返回的内容匹配 `index.html`，缺少帮助正文 |
| `/help/old/` | 已删除的文章返回 SPA | 预期 404 且有自定义错误页 |
| `/assets/lost.js` | 丢失资源返回 HTML | 应为 404 的请求返回 200 |
| `/settings` | HTML 正确，但 JS 入口返回 SPA | 脚本 MIME 和字节均不匹配 |

附加反例覆盖旧文章仍保留正确标题、错误脚本地址、GET 正常但 HEAD 500、跳转丢失查询、跳转到外部域名和隐藏文字。浏览器对照额外验证两种 HTTP 单独无法确认的情形。

- `/#/settings` 和 `/#/lost` 取得相同的 SPA 外壳和入口。用 Settings 作为期望视图时，仅前者通过。
- 原始 HTTP 和新浏览器都能读到 Help。模拟上次已安装全站导航回退的 Worker 后，相同 URL、状态 200，却显示 Dashboard。预先受控的页面能检出，并记录来自 Service Worker。普通 CLI 的全新上下文无法复现所有老用户状态。

## 回归结果

[结构化结果](results/compatibility-1.2-dev.json)记录分项与包摘要。macOS ARM64，Node 22.22.2、Vite 8.4.4、React 19.3.1 和 Vue 3.5.48。独立安装项目额外复制了检查器和同一份示例清单，项目本身从本地 npm 归档安装。测试套件包含重叠场景。

| 检查 | React | Vue |
| --- | ---: | ---: |
| 核心测试 | 105/105 | 79/79 |
| Chromium | 20/20 | 19/19 |
| Apache | 6/6 | 6/6 |
| Nginx | 2/2 | 2/2 |
| 静态文章脚本与首屏检查 | 1/1 | 1/1 |
| 隔离安装及单文件检查器 | 85/85 | 88/88 |
| React 19.1.2 或 Vue 3.5.27 | 48/48 | 48/48 |

- 完整类型检查、6 个示例、6 个双语快速上手场景通过。G03 的 Vite 与混合站首屏 JS gzip 差值都是 0 B。登录、草稿、开发热更新、文件发现、懒加载、MDX、水合、后退与刷新均包含在本轮检查中。
- 对照 1.1.3 正式包，21 个运行文件、6 份类型声明和六个示例的 44 份生产产物全部逐字节一致。`sidepages.json` 仍为 v1。两份 SPA 审计与 1.1.3 的记录仅版本号不同。开发版插件压缩包 50,613 B，仍低于 50 KiB。检查器单独生成，含解析器和许可声明，未增加页面脚本。
- 只读核对现有 1.1.3 官网。用 `59a1656` 对应的产物为基线，46 个静态页面、两个 Hash 视图和一条 404 共 49 项通过。两个视图的直达、刷新均通过。此项只验证新工具可以检查已上线的旧版本。
- Vue 的一个 Apache 集成用例在最终完整运行中用了约 60 秒，结果通过。单独复跑三次均通过，耗时约 1.24–1.26 秒，未定位首次等待的原因。

## 复验边界

运行 `npm run release:check`、`npm run test:nginx`、`npm run test:versions`，并分别以 `SIDEPAGES_FRAMEWORK=react` 和 `SIDEPAGES_FRAMEWORK=vue` 执行 `node tests/spa-audit.mjs`。Nginx 可执行文件可用 `NGINX` 指定。需要匹配的 Chromium、Apache 和 Nginx。

地址覆盖取决于项目提供的具体样本。HTTP 验证不会解析业务 Router 或登录守卫。浏览器使用声明的可见元素，只证明被检查的视图，不能替代登录支付、多步骤流程、所有异步分支和旧缓存回访验证。个性化 HTML、CDN 注入及脚本重写可能引起严格比对差异。本轮本地验收不涵盖外部业务生产系统、Linux 或 Windows。
