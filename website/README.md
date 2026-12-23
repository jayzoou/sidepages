# SidePages 官网与文档

站点独立使用 `sidepages@1.2.0`、React 19 和 Vite 8。锁文件固定 npm 压缩包来源和完整性。无需在仓库根目录安装依赖或构建本地 SidePages。请保留仓库的 README 和 docs 目录，站点在构建时读取其中的内容。

## 离线复验冻结包

官网锁文件固定 npm 的 1.2.0 正式包。在线环境直接按下方“本地运行”安装即可。离线复验时，从仓库根目录用本机保留的发布归档预热 npm 缓存。其余官网依赖也已缓存时，可按以下步骤离线复现。若其他依赖未缓存，可去掉 `npm ci` 的 `--offline`。先核对包的 SHA-256 和完整性，禁止把机器路径写进锁文件。

```sh
echo '4dea2fb0ba094deacd2cd3e97ba881625533108631070cd35f5650999e364797  releases/1.2.0/sidepages-1.2.0.tgz' | shasum -a 256 -c -
npm cache add --offline ./releases/1.2.0/sidepages-1.2.0.tgz
cd website
npm ci --offline --no-audit --no-fund
npm test
```

独立路由检查器见[中文指南](../docs/check-routes.zh-CN.md)和[正式版附件](https://github.com/jayzoou/sidepages/releases/tag/v1.2.0)。官网不依赖检查器运行。

## 本地运行

使用 Node.js 22.22+ 和 npm 10。从仓库根目录进入站点。

```sh
cd website
npm ci
npm run dev -- --host 127.0.0.1
```

打开 Vite 输出的地址，保留 `/sidepages/` 前缀。英文首页位于前缀根目录，简体中文首页位于 `/sidepages/zh/`。要观察实际网络开销，请使用生产构建预览。开发服务器会注入 Vite 客户端。

```sh
npm test
npm run preview -- --host 127.0.0.1
```

## 在同一次构建中体验三种页面

| 前缀后的路径                                      | 行为                                                                    |
| ------------------------------------------------- | ----------------------------------------------------------------------- |
| `docs/react/`、`zh/docs/vue/`                     | 默认静态 HTML，禁用脚本后仍能切换语言和阅读代码                         |
| `examples/`、`playground/`                        | 仓库示例的运行方法和三个站内演示                                        |
| `blog/`、`zh/blog/`                               | 由动态模板和构建时数据生成独立文章                                      |
| `benchmarks/`、`zh/benchmarks/`                   | 1.2.0 包体与 1.1.0 的脚本、冷构建、Vue 增量和首屏实测                            |
| `demo/calculator/`、`zh/demo/calculator/`         | 仅这两个页面水合。HTML 自带初始报价，启用脚本后可调人数和计费周期       |
| `demo/app/#/dashboard`、`demo/app/#/zh/dashboard` | 同一个 SPA 的两个语言入口。计数只存于当前浏览器，切换视图和刷新均可保留 |

## 内容维护

- [路由和章节](src/site.ts) 统一维护文档顺序、语言路径与站内链接。共享组件位于 [components](src/components)，页面入口位于 [static-pages](src/static-pages)。新增内容时同时提供两种语言，更新 [产物检查](scripts/check.mjs) 中的页数。
- [文档生成器](src/content/manual.ts) 复用仓库的双语 README 和指南，并加入站点配置、教程及交互入口。提取依赖标题和示例标记，修改上游文档后请运行测试。Markdown 解析和 Shiki 高亮只在构建时执行。
- [构建手记](src/content/posts.ts) 的两种语言共用 slug。[性能数据](src/content/results.ts) 从[当前包记录](../docs/results/release-1.2.0.json)、[标准样本](../docs/results/1.1-standard.ndjson)、[增量样本](../docs/results/1.1-vue-incremental.ndjson)和[基准包记录](../docs/results/release-1.1.json)读取。更新版本时应同步核对来源、完整性和样本环境。
- [Vite 配置](vite.config.ts) 将 SPA 限制在 `/demo/app/`，使用 HashRouter 兼容目录首页，跨出 SPA 使用普通链接。[构建收尾脚本](scripts/finalize.mjs) 添加语言、canonical 与 hreflang，并校验每页都有对应译文。默认站点源为 `https://jayzoou.github.io`，可用 `SITE_ORIGIN` 覆盖域名。路径前缀由 Vite 的 base 控制。

## 验收

若尚未安装与锁文件匹配的浏览器，先运行 `npx playwright-core install chromium webkit firefox`。在 `website/` 运行以下命令。

```sh
npm test
npm run test:browser
npm run test:browser -- webkit
npm run test:browser -- firefox
npm run test:lighthouse
```

`npm test` 完成类型检查、构建、产物校验和 HTTP 复验规则测试。`npm run test:verification` 通过回环服务器和 Chromium 注入 503、200 错页和资源故障，不访问公网。浏览器测试及 Lighthouse 读取已有的 `dist/`，自动启动仅绑定回环地址的静态服务器，按目录首页和真实 404 响应请求。可用 `npm run test:lighthouse -- zh/ docs/react/` 抽测单独页面。详见[本地验收记录](VALIDATION.md)。

## GitHub Pages

[官网](https://jayzoou.github.io/sidepages/zh/) 的发布由 [Website 工作流](../.github/workflows/pages.yml) 管理。Pages 来源选择 GitHub Actions。推送到 main 并修改 website、docs、双语 README 或工作流时自动触发，也可在 Actions 中对 main 手动运行。站点依赖通过独立锁文件安装，仅将通过检查的 website/dist 上传至 Pages。只有部署任务拥有 Pages 和 OIDC 写权限。

构建时从清单生成 [sitemap.xml](https://jayzoou.github.io/sidepages/sitemap.xml)，包含 46 个可索引页面。工作流在验收任务中用同一提交和锁文件重建基准。先以回环测试确认故障能被识别，再核对线上首页版本、清单和站点地图，通过 Chromium 验证实际收到的文档、JS、CSS 和页面交互。若发布后验证失败，部署不会自动撤销。检查运行日志，修复问题或用 git revert 回退对应改动后推送。

请从与线上部署对应的提交运行复验，先按上方说明安装浏览器。可将 `GITHUB_SHA` 设为对应的 40 位提交号，要求线上版本标记匹配。未设置时只允许页面末尾的部署标记与本地构建不同。运行 `npm run test:live:all` 会先构建一次，再按 Chromium、Firefox、WebKit 的顺序串行检查。全站文件核对和 Lighthouse 建议另行执行。以下单浏览器命令可用于单独排查。

```sh
npm run test:live
npm run test:live -- webkit
npm run test:live -- firefox
npm run test:lighthouse -- --live
```

线上 Lighthouse 使用真实网络和移动端模拟，沿用本地预算，结果受网络和缓存影响。

### 遇到异常时

- 日志中的 `Pages verification` 记录 UTC 时间、客户端、视口、路径、状态、耗时、可用的缓存和请求 ID、响应字节数与 SHA-256。正文不可读取时保留状态和可用响应头。不要上传 Cookie、完整正文或含私密查询参数的地址。
- 对预期返回 200 的线上文档和启动检查，直接 GET 首次遇到 502、503 或 504 可复验一次。按 `Retry-After` 等待，无有效指示时等一秒，超过十秒则直接失败。首个响应记为 `retry`，复验成功记为 `recovered` 并在 Actions 提示警告。重复失败仍会阻止验收通过。
- 错误正文、意外跳转、404 状态或正文异常、脚本和样式不一致都直接失败。只有首页正文完全相同且版本标记滞后时才等待部署同步。浏览器暴露 304 时，要求当前页面先前已核验同一 URL 的 200，且 ETag 和本地期望内容相符。新的 200 即使带有相同 ETag 也必须重新核对正文。
- 保留第一次异常记录。若同一路径反复失败，请对照相近时间和其他节点的响应，使用请求 ID、发生时间和部署提交进一步排查。
