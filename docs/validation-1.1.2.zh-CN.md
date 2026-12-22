# SidePages 1.1.2 接入兼容性验收

**1.1.2 是 SPA 接入兼容性补丁。** 对使用独立静态 URL、默认 CSS 拆分的 Vite 项目，未在本轮回归里发现原有功能退化。1.1.1 与 1.1.2 在相同环境构建的六个示例共 44 个产物，文件名和内容全部一致。包内 6 个类型声明也逐字节一致。未修改公共选项、依赖范围或 `sidepages.json` 格式。

两个组合仍需接入方先处理。关闭 CSS 拆分再开启水合时，页面样式可能隐藏原应用按钮。静态 URL 与业务路由重名时，用户点击和刷新可能进入不同页面。前者新增告警，后者保留现有静态页面优先规则。

## 复现与修复

[1.1.1 记录](results/spa-audit-1.1.1.ndjson) 和 [1.1.2 记录](results/spa-audit-1.1.2.ndjson) 来自同一个[观察脚本](../tests/spa-audit.mjs)。以下结果在 React 和 Vue 均复现。断言位于[请求与路由](../tests/hosting.test.mjs)、[浏览器交互](../tests/browser.mjs)和 [MDX](../tests/mdx.test.mjs)。

| 场景 | 1.1.1 | 1.1.2 |
| --- | --- | --- |
| SPA 导入 `document.graphql?raw` | 开发时 500，入口未执行 | 返回 200，入口执行。另测 `?url`，下载结果和原文件逐字相同。无静态页时也验证 |
| 子目录水合 MDX | 开发模块 500，点击后仍为 0 | 开发、预览都能从 0 点到 1。内置和外接编译器均检查样式和控制台 |
| 只改帮助页 | SPA 整页刷新，内存草稿丢失 | 静态文档订阅更新，SPA 保留草稿。另测水合首页和动态页导入的数据变化 |
| 仅允许 `/app/`，无静态首页 | 开发时根路径和 `/index.html` 意外进入应用 | 开发与预览均返回 404，`/app/login` 仍进应用。另测纯静态模式、自定义 404 和非根 base |
| 既有 `/assets/help/` 页面 | 开发 404，预览 200 | 示例中两端都返回 200，短地址都 308 并保留查询串。构建提示迁移到资源目录外 |
| 根动态模板加载失败 | 固定 `/help/` 也 500 | 固定页及专用 SPA 前缀可访问。归属未明的单段路径仍报错，完整构建仍会校验所有模板 |

### 追查时额外发现的问题

- **Vue 首次打开水合 MDX 时，另一个 SPA 标签页会刷新。** Vite 在首次请求时才发现 Vue JSX 运行时，重新优化依赖。开发模式下对启用 MDX 和水合的 Vue 项目提前声明这两个运行时。测试先在仪表盘保存内存草稿，再打开计算器并实际点击，最后回读原标签页的草稿。
- **请求可能把已经失效的动态路径写回缓存。** 在 Vite 的 `watchChange` 中模拟 250 毫秒异步处理，在更新过程中请求页面，曾出现新页面持续 404。现在由 `hotUpdate` 在 Vite 更新模块图后清理路由缓存。关闭 HMR 时，在其他监听钩子执行完毕后再安排刷新。两种配置都断言新页面有正文、旧地址返回 404。与原数据变更测试一起重复 10 轮，50 次均通过。
- **导入获取 URL 成功，实际请求文件却拿到 SPA HTML。** 开发请求现在根据浏览器请求目标、HTML 协商、Vite 查询标志及实际文件判断。明确的导航仍可带 `?raw`、`?import` 和 `?url=x`。资源与代理继续交给 Vite 处理。

实现见[开发与预览中间件](../src/core/server.ts)、[水合入口](../src/core/hydration.ts)及[插件钩子](../src/core/plugin.ts)。

## 验收条件与证据

环境为 macOS arm64、Node 22.22.2、Vite 8.4.4、React 19.3.1、Vue 3.5.48。不同轮次存在重复场景，分别计数。

| 检查 | React | Vue | 重点 |
| --- | ---: | ---: | --- |
| `npm test` | 90/90 | 64/64 | 路由矩阵、代理、数据变更、MDX、缓存、批处理、水合、千页构建 |
| `npm run test:browser` | 16/16 | 15/15 | Chromium 159，React Router 7.18.8、Vue Router 4.6.5，根目录与子目录，直达、刷新、返回、懒加载、登录、状态持久化和禁用脚本 |
| `npm run test:deploy` | 6/6 | 6/6 | Apache 2.4.67，含子目录真实浏览器导航 |
| `npm run test:paint` | 1/1 | 1/1 | 给相邻页面开启水合后，普通文章 HTML 保持不变 |
| npm 包独立安装 | 76/76 | 79/79 | 最终 `.tgz` 在两个独立项目中安装，验证可选依赖、类型、文档示例和运行时 |
| `npm run test:nginx` 对应的本地套件 | 2/2 | 2/2 | Nginx 1.31.11，使用 A、B 两种配置，共回放 92 个请求 |
| 较早的框架版本 | 41/41 | 41/41 | React 19.1.2、Vue 3.5.27，Vite 同为 8.4.4 |
| Firefox 159.0 专项 | 8/8 | 8/8 | 资源导入、两类热更新、CSS、内置和外接 MDX 开发及预览 |
| WebKit 27.2 专项 | 8/8 | 8/8 | 与 Firefox 相同的断言 |

`npm run release:check` 完整通过。六个示例均完成类型检查和构建，示例浏览器用例通过 6 项。双框架各有 9 个初版专项用例在旧实现失败。随后拆开 MDX 开发和预览环境，增加实际下载、双标签页和并发更新检查。

**额外浏览器验证。** 在临时副本中为 `browser.mjs` 和 `mdx.test.mjs` 更换 Playwright 引擎，保留原断言。Firefox 启动时使用独立的 `MOZ_APP_DATA` 和 `MOZ_LOCAL_APP_DATA` 目录，参见 [Mozilla 的启动问题记录](https://bugzilla.mozilla.org/show_bug.cgi?id=2060476)。Nginx 从官方源码编译，在临时目录运行，校验值取自 [Homebrew 配方](https://formulae.brew.sh/api/formula/nginx.json)。

**官网。** 临时副本中的 Firefox 测试曾在禁用 JavaScript 后等待超时。将该场景的页面内异步等待改为网络空闲和 DOM 读数后，使用 1.1.2 的官网在 Chromium、WebKit、Firefox 都完成了全程验证。详见[官网验收](../website/VALIDATION.md)和[安装包记录](results/release-1.1.2.json)。

**产物核对。** 在同一个临时应用目录中依次解包两版 npm 包，逐个示例重新构建，对照相对路径与每个文件的 SHA-256。[对比记录](results/compatibility-1.1.2.json)包含版本、包摘要和文件差异。测试包包含 43 个文件，压缩后 50,155 B，低于项目的 50 KiB 上限。

**原应用开销。** [数据博客对照](../tests/browser.mjs)中，添加静态内容前后，SPA 首屏 JS 的 gzip 大小在 React 均为 128,277 B，在 Vue 均为 37,181 B。[另一个启用水合计算器的样例](../tests/budget.mjs)相对原生 Vite 分别增加 709 B 和 140 B。这组对照衡量启用功能的成本。与旧版插件之间的差异见上面的逐文件对照。

**复测方法。** 在装好依赖、Chromium 和 Apache 的机器上运行 `npm run release:check`，另跑 `npm run test:nginx`、`npm run test:versions`。先执行 `npm run build`，再分别运行 `node tests/spa-audit.mjs` 和 `SIDEPAGES_FRAMEWORK=vue node tests/spa-audit.mjs` 可重建两行观察记录。该脚本保留风险反例，成功退出只表示记录完成。

## 发布后复验

> 更新于 1.1.3。下文保留 1.1.2 的实测记录。启动时漏掉新增事件后无法发现页面的问题已在 [1.1.3](validation-1.1.3.zh-CN.md) 修复，刷新目标页面即可复查。

[npm 正式包](https://www.npmjs.com/package/sidepages/v/1.1.2)与从 [v1.1.2](https://github.com/jayzoou/sidepages/releases/tag/v1.1.2) 干净副本重新构建的包逐字节一致。直接从 Registry 安装后，React 76 项、Vue 79 项通过。[官网部署](https://github.com/jayzoou/sidepages/actions/runs/51160055540)完成，46 个公开页面的正文、版本标记、语言链接、脚本数量及站点地图已核对。

**仍有一个开发期限制。** [Linux 工作流的两次运行](https://github.com/jayzoou/sidepages/actions/runs/51163418312)都在 React 的显式入口测试中失败。首次请求得到 404 后，立即创建 `entries()` 返回的新页面，约 3 秒后仍未读到页面。该任务在此停止，后续步骤未执行。

在 macOS 上切换至 Node 文件监听后端，1.1.1 和 1.1.2 都能复现。失败时只观察到 `change` 或没有事件，缺少 `add`，此前的路由表仍在使用。重启 Vite 后可以读到新增页面。首轮 Linux 日志没有文件事件记录，无法仅凭其断言失败确定原因。

建议在启动 Vite 前生成文件。若遇到持续的 404，先核对 `entries()` 返回值，再重启开发服务器。此现象涉及开发时的文件监听。生产构建会重新读取入口。

发布后的[入口测试](../tests/entries.test.mjs)区分两种情况。目录已纳入监听时，要求请求依次返回 404、带正确正文的 200、404。启动后立即写入时，单独记录事件和响应，收到 `add` 必须刷新，且重启后必须能读到页面。未收到 `add` 时的 404 会在日志中标明，恢复测试通过不代表漏事件已修复。此补充没有更改 1.1.2 的运行代码。上表保留标签版本的用例数。

## 接入前仍要检查

| 风险 | 验收建议 |
| --- | --- |
| `hydrate` 有实际入口且 `build.cssCodeSplit: false` | 故意使用全局 `button { display: none }` 的反例在两个框架里仍能隐藏登录按钮。其他三种组合可见。构建提示配置和部分页面，保留用户显式设置。优先恢复拆分，或改为 CSS Modules、Vue scoped、页面专属选择器。测试同时检查颜色、间距、点击和局部样式是否进入 SPA |
| 旧路由与静态页重名、Hash 首页 | 同名 `/settings` 点击显示 Settings，刷新后是 Public。根 Hash 路由依赖原首页，新增静态首页会接管它。上线前把登录、回调、设置等旧地址分别直接打开、应用内点击和刷新 |
| 动态模板、保留路径与查询 | 根 `[slug]` 数据源异常时，默认根回退下的 `/login`、`/dashboard` 仍可能 500。优先将内容放在 `/blog/[slug]`。核对 `/@jay`、类似文件后缀、编码斜杠、百分号和 `staticScopes`。缺少浏览器请求目标时，带空值模块标志的文档请求应显式发送 `Accept: text/html` |
| 热更新和跨文档状态 | 静态页之间仍可能一起重载。修改 SPA 自身依赖、配置或引入此前未知的第三方依赖仍可能触发 Vite 重载。用户从 SPA 导航到独立 HTML 前应保存未提交数据 |
| 上线环境 | 旧 Service Worker 把全部导航回退到 SPA 时，帮助页仍能以 200 显示仪表盘。检查真实 CDN 和缓存命中的正文，排除静态 URL，尤其要避开宿主保留的 `/assets/`。测试未连接生产站点，未覆盖任意业务项目、第三方插件或 Vite 实验性打包开发模式 |

下一版建议沿用[原方案](sidepages-1.2-plan.md)，先做业务 URL 清单对照和部署后内容验证，优先识别返回 200 却显示错误页面的情形。
