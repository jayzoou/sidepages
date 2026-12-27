# SidePages 更新记录

## 1.2.1

- Warn when Windows 8.3 aliases can break Vite dev or production output. 检测到 Windows 短路径时提示改用完整路径重启并重新构建。
- Recheck MDX source content in dev when file events are missed or edits overlap. 修复连续保存 MDX 后开发服务器可能返回旧正文的问题。
- If the source changes during three consecutive renders, dev reports an error. Reload after saving. 连续三次渲染期间都发生改稿时，开发服务器会报错，保存完成后刷新即可。

## 1.2.0

- **Route checks** — The [standalone CLI](https://github.com/jayzoou/sidepages/blob/v1.2.0/docs/check-routes.md) checks protected URLs, build files and deployed HTML, JS and CSS. Optional Chromium checks verify content and hydration entries on open and reload.
- [独立检查器](https://github.com/jayzoou/sidepages/blob/v1.2.0/docs/check-routes.zh-CN.md)可识别 SPA 路由冲突、漏页和 HTTP 200 错页。请从 GitHub Release 下载，插件依赖和清单 v1 保持不变。
- **Dev / preview** — Use the custom 404 for missing dotted document paths such as `/help/v1.2`. 修复带点路径丢失自定义 404 正文的问题。

## 1.1.3

- **Vite dev** — Discover new pages even if Vite misses an add event at startup.
  修复启动时新增页面持续返回 404 或误入 SPA 的问题。

## 1.1.2

- **Vite dev** — Pass module requests and custom assets to Vite before page discovery. Fix MDX hydration, scoped SPA fallbacks and static edits reloading SPA tabs. Fixed pages and dedicated SPA prefixes skip unrelated dynamic loaders.
  修复开发时自定义资源导入、MDX 水合、限定范围后源首页误返回，以及编辑静态页导致 SPA 重载的问题。固定页面和独立 SPA 前缀不再依赖无关动态模板。
- **Build warnings / 构建提示** — Warn about hybrid hydration with `build.cssCodeSplit: false` and pages under `/assets/`. Existing settings and URLs are preserved.
  混合站水合且关闭 CSS 拆分、页面位于 `/assets/` 时给出提示。保留原配置和 URL。详见[接入建议](docs/zh-CN/guide.md)。

## 1.1.1

- Shorter React and Vue quick starts, task-based API docs and complete `PageHead` fields. Runtime unchanged.
- 精简[快速开始](docs/zh-CN/quick-start.md)，补充路由、水合及 `lang`、`robots` 文档，运行时不变。

## 1.1.0

- **Pages / 页面** — Map URLs to components with `entries()`, or use `indexNames`, `wrap` and `resolvePage` with directory discovery. Read the final asset map via `onPagesResolved`.
  显式指定入口或复用已有目录、布局与路由。构建回调提供每页的水合入口、样式和模块信息。
- **MDX** — Set `mdx: true` with the optional `@mdx-js/rollup` peer, or choose `mdx: 'external'` to keep your pipeline. Built-in transforms are cached by default.
  React 和 Vue 均可直接扫描 MDX。内置编译缓存可通过 `mdxCache: false` 关闭，外部插件链自行管理缓存。
- **HTML** — Configure `document`, page language and robots metadata. Fixed duplicate viewports and Vue functional pages with missing content.
  新增文档默认值和页面语言、索引策略。修复重复 viewport 与 Vue 函数组件正文缺失，改进空目录诊断。
- **Builds / 构建** — Large sites render in batches. Eligible Vue projects isolate compilation and overlap it with output cleanup on cached rebuilds. Set `renderBatchSize: false` for process-local state.
  大站分批回收渲染线程。符合条件的 Vue 增量构建可并行编译和清理旧输出。依赖主进程状态时可关闭隔离。
- **Caching / 缓存** — Opt into `renderCache` for deterministic pages. Dependency checks cover the chunks each page evaluated. Bump the key when external inputs change.
  页面缓存默认关闭。按实际执行的依赖检查变更，构建图外的输入变化时请更新版本键。
- **Upgrade / 升级** — Keep the 1.0.1 config, peer ranges and manifest v1. Hydration remains opt-in. See [Migration](docs/en/migration.md).
  原配置、依赖范围和清单 v1 保持兼容。回退时一起恢复配置、锁文件和产物。详见[迁移指南](docs/zh-CN/migration.md)。

## 1.0.1

- 更新 npm 主页、双语文档与包内说明，运行时不变。

## 1.0.0

- 固定 React、Vue 与部署三个 ESM 入口，保留 0.5 默认值和清单 v1。支持混合站、纯静态站、构建时数据、动态路径和按页水合。
- 加强配置、路径、资源和水合数据校验，修正缺失资源、带点路径和 HTML 内容协商，隔离开发时的页面加载错误。
- 补充 Apache、Nginx、Worker、首屏和隔离安装测试。见 [API 参考](docs/zh-CN/api.md) 与[迁移说明](docs/zh-CN/migration.md)。

## 0.1–0.5

依次实现 React 基础构建、内容站、Vue 适配、选择性水合、静态部署适配与构建基准。

[1.1.3 及更早版本的完整记录](https://github.com/jayzoou/sidepages/blob/v1.1.3/CHANGELOG.md)
