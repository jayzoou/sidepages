# SidePages 1.2.0-rc.0 候选验收

**历史记录**　本页保留候选分支 `codex/release-1.2.0-rc.0` 的验收过程与当时的发布条件。正式版结果见 [1.2.0 验收记录](validation-1.2.zh-CN.md)。

[项目复盘与投入建议](sidepages-1.2-review.zh-CN.md) · [结构化数据与校验值](results/compatibility-1.2-rc.0.json) · [检查器指南](check-routes.zh-CN.md) · [dev.1 错页实验](validation-1.2-dev.1.zh-CN.md)

## 本轮修正

| 原因和后果 | 候选版处理 | 验证 |
| --- | --- | --- |
| 在静态作用域中，开发和预览将几乎所有带点路径视为资源。状态同为 404 时，实际正文可能缺失 | 复用已有资源判定，与 Fetch 的自定义 404 规则对齐。保留公开文件优先级和已知资源后缀 | [开发、预览、Fetch](../tests/hosting.test.mjs) 检查 `/site/help/none.x` 和 `/site/help/v1.2` 的正文。[Apache 和 Nginx](../tests/check-host.mjs) 加入带点缺失路径 |
| 仅凭清单归属和文件存在会放过被 SPA 回退文档替换的静态页、空白文件。离线时未核对直接依赖 | 比较解析后的文档指纹，拒绝空白 HTML，在离线模式也验证范围内的 JS 入口和样式表是否存在 | [双框架回归](../tests/check.test.mjs) 覆盖替换、删除、缺失依赖和非根 base，离线结果没有 HTTP 响应 |
| 有正文、标题正确，页面原有操作仍可能失效 | 静态规则可声明 `hydrate`，校验 SidePages 根节点、相邻的有效 JSON 数据和外部模块入口。旧规则省略该字段时维持原行为 | 覆盖开关反转、损坏的 JSON、无效模块类型和模板内伪标记。实际点击另外验证 |
| 前后两次都未生成新文章，差异报告无警告 | 补充独立发布清单的示例和回归。检查器沿用显式 URL，未添加站点爬虫或 XML 依赖 | 预览实测漏页仍可收到 SPA 200。新增预期 URL 后离线检查失败 |

对 1.1.3，插件的 21 份运行文件仅 `core/server.js` 变化，6 份类型声明、6 个示例的 44 份生产文件逐字节一致。保持 v1 清单和三个导出入口，插件不包含检查器或 Playwright。候选插件包 50,610 B，私有检查器包 58,650 B，单文件检查器 182,657 B。独立包离线安装无附加依赖，解包后的脚本与单文件一致。macOS 含空格路径调用 npm bin 通过。

## 真实项目复核

在本地隔离副本使用 Vite 8.4.4。对照的是已经适配 SidePages 的项目，不能由此推出任意原始项目都可无改动接入。保留第三方材料在仓库之外。

- **useThisHook，React 19.3.0**。复用路由清单、沿用旧清单、仅四页关闭水合三组分别有 76、72、76 份构建文件。固定路径和依赖，清空输出后轮换 1.1.3 与候选插件，各组逐文件哈希一致。
- **TubeSavely，Vue 3.5.46**。独立静态页和额外挂载应用的版本分别为 28、49 份文件。与历史目录直接比较有哈希差异，固定路径、依赖和输入后，两版插件逐文件一致。无需放宽部署校验。
- **复建差异**。React 项目已有 `dist` 时重建，样式文件和引用它的文件会变化。移开旧目录后可重现干净结果。该现象在两版均出现，尚未定位到具体上游实现。CI 应使用干净的输出目录，并保存实际部署的同一次构建，避免另建一份作为对照。

使用带校验值的候选 CLI 重新读取原实验保存的 v1 构建。预期来自项目的内容数据或站点地图，按业务区分哪些 URL 应为静态页。HTTP 使用本机 Fetch 处理器，未请求第三方站点。

| 对照 | 结果 |
| --- | --- |
| useThisHook 上一版的 56 条地址，旧清单对旧产物 | 56 条通过，0 警告。差异检查无法发现两次都遗漏的新地址 |
| 以新站点地图的 60 条地址检查只生成 56 页的构建 | 准确发现 `/guides`、`/await-confirm-dialog`、`/promise-modal-without-ui-kit`、`/ssr-safe-localstorage` 落入 SPA |
| 同一批 60 页，4 页关闭水合 | 仅查归属时 dev.1 全部通过。候选版加 `hydrate: true` 后精确报告这 4 页。正常水合与补全语言的两组各 60 条通过 |
| TubeSavely 两个版本 | 每组 3 个静态入口、6 个 SPA 地址，离线和 HTTP 各 9 条通过 |
| AI Arsenal 和 X Thread Draft Tool 历史输出 | 从 13 组数据推导 1,356 个地址，旧输出准确报出缺失的两个工具，新输出全部通过。另一个项目的法务页与首页共 3 条通过 |
| 两个主动注入的错页 | React 指南改送 SPA，Vue 的 YouTube 页改送 TikTok 页。规范跳转后 GET、HEAD 均为 200，检查器各拦下 1 条，其他样本通过 |

**交互检查**　Chromium 阻止外部请求和 Service Worker，使用 390 和 1280 像素两种宽度。五组各两次，直达和刷新均为 200，正文可见。两种宽度下，React 指南正常水合时复制和主题切换都成功，关闭水合时两个操作均无效。复制测试截获 `clipboard.writeText`，未写系统剪贴板。漏生成的同一个地址通过原 SPA 也能正常交互。Vue 两组点击链接后均到达 `/platforms`，确认挂载且标题为 Supported Platforms。React 样本未配置语言时静态文档缺少 `lang`，需明确传递 `document.lang`。

这些故障是人为构造或实验中已知的变体。结果只说明本次样本表现，无法推导生产误报率和漏报率。

## 本地回归

macOS ARM64，Node 22.22.2，npm 10.9.7，Chromium 159.0.8154.6。格式、类型、6 个示例和双语安装示例通过。首次全量核心为 110 和 84 项，补充独立清单遗漏回归后再次运行核心，以下记录最后结果。各套件有重叠。

| 验证 | React | Vue |
| --- | ---: | ---: |
| 核心 | 111/111 | 85/85 |
| Chromium | 23/23 | 22/22 |
| Apache | 6/6 | 6/6 |
| Nginx | 2/2 | 2/2 |
| 首屏 | 1/1 | 1/1 |
| 隔离安装 | 85/85 | 88/88 |
| React 19.1.2 或 Vue 3.5.27 | 48/48 | 48/48 |
| 启动文件监听，每轮 5 项 | 10/10 轮 | 10/10 轮 |

20 次启动专项均观察到新增事件列表为空，首次访问仍得到 200。原应用加静态博客的首次 JS gzip 增量在两套框架均为 0 B。另一组增加水合计算器时，React 和 Vue 分别增加 706 B 和 147 B。该数据仅描述样例。

```sh
npm ci
npm run release:check
npm run test:nginx
npm run test:versions
SIDEPAGES_FRAMEWORK=react node tests/spa-audit.mjs
SIDEPAGES_FRAMEWORK=vue node tests/spa-audit.mjs
```

需要对应的 Chromium、Apache 和 Nginx。环境及监听专项见[兼容性工作流](../.github/workflows/compatibility.yml)。`release:check` 只做本地验证与打包，同版本已有不同归档时会拒绝覆盖。

## 首轮远端验收与修正

[49d24e5 的 Actions](https://github.com/jayzoou/sidepages/actions/runs/51192624756) 通过 Linux x86-64 全部作业和 Windows Server 2025 CLI 作业。Linux 插件归档 51,136 B，距 50 KiB 预算只剩 64 B。Windows 在含空格的目录中离线安装私有 CLI，两套示例各 6 条通过。

使用[官网部署归档](https://github.com/jayzoou/sidepages/actions/runs/51176905558)的源提交和锁定依赖做对照。官网展示的版本和内嵌示例保持 1.1.3，隔离构建使用单独的 Vite 配置切换到候选插件。生产归档、1.1.3 对照、候选构建和官网实际响应的 64 个文件逐一核对，内容一致。没有替换正式站点。线上 68 条基准规则通过，包含 11 组视图的直达和刷新。Chromium、Firefox、WebKit 各 4 个视口通过官网回归。

另外发现两处需要修正的部署检查行为。目录补斜杠时 GitHub Pages 实际返回 301，默认要求 308。增加显式的 `deployment.allowDirectory301`，保留严格模式和目标内容核对。另一处是在隔离浏览器中替换水合入口后，服务器渲染的初始金额仍然正确，点击却无效。同时声明 `hydrate: true` 与 `view` 时增加浏览器脚本检查。具体边界见[检查器指南](check-routes.zh-CN.md)。本页上方的归档校验值和用例数量仅对应首次推送前的本机快照。

官网使用 HashRouter。实际可用地址是 `/demo/app/#/settings`，直接访问 `/demo/app/settings` 得到 404。`/docs/index.html` 返回 200，没有重定向。两项均不符合 SidePages 的默认托管规则，检查器继续报告。依赖这些重写的项目需要自行配置宿主。

## 后续放行结果

- [x] 修正后的[候选提交](https://github.com/jayzoou/sidepages/actions/runs/51195637542)和[正式提交](https://github.com/jayzoou/sidepages/actions/runs/51197883564)均通过 Linux x86-64 和 Windows CLI 作业。
- [x] 完成现有公开部署和隔离项目的验收。真实登录态、第三方授权回调和存量客户端的旧 Worker 升级仍需要接入方单独验证。
- [x] [正式版](validation-1.2.zh-CN.md)通过 npm 发布插件，通过 GitHub Release 提供可校验的单文件 CLI。本地 CLI 测试包保持私有。

**现存边界**　[SPA 审计](../tests/spa-audit.mjs) 与 dev.1 只差版本号。相同地址仍可能因静态首页拦截 Hash、旧 Worker 返回错误文档、关闭 CSS 拆分并引入全局样式、根级动态加载器抛错而受影响。保留路径、资源后缀和编码分隔符也可能与原生 Vite 不同。默认 300 ms 的稳定窗口不能覆盖任意延迟，使用业务就绪信号和关键正文。检查器不执行点击，未覆盖全部异步依赖、第三方样式、搜索收录或真实生产缓存。
