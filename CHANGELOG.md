# SidePages 更新记录

## 1.1.3

- **Vite dev** — Discover new pages even if Vite misses an add event at startup.
  修复启动时新增页面持续返回 404 或误入 SPA 的问题。

## 1.1.2

- **Vite dev** — Pass module requests and custom assets to Vite before page discovery. Fix MDX hydration, scoped SPA fallbacks and static edits reloading SPA tabs. Fixed pages and dedicated SPA prefixes skip unrelated dynamic loaders.
  修复开发时自定义资源导入、MDX 水合、限定范围后源首页误返回，以及编辑静态页导致 SPA 重载的问题。固定页面和独立 SPA 前缀不再依赖无关动态模板。
- **Build warnings / 构建提示** — Warn about hybrid hydration with `build.cssCodeSplit: false` and pages under `/assets/`. Existing settings and URLs are preserved.
  混合站水合且关闭 CSS 拆分、页面位于 `/assets/` 时给出提示。保留原配置和 URL。详见[接入建议](docs/zh-CN/guide.md)。

## 1.1.1

- Shorter [React and Vue quick starts](README.md) and a bilingual [API reference](docs/en/api.md) organized by task. Compare SPA fallback rules and see how to select exact URLs for hydration. Added the missing `lang` and `robots` fields to the documented `PageHead` type.
- 精简 React 和 Vue [快速开始](docs/zh-CN/quick-start.md)，按使用场景整理[双语 API 参考](docs/zh-CN/api.md)，补充路由回退对照表和按页水合示例，补全文档中 `PageHead` 的 `lang` 与 `robots` 字段。
- Runtime, public API, type declarations and dependencies are unchanged from 1.1.0. 运行时、公共 API、类型声明和依赖与 1.1.0 一致。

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

- npm 主页指向 [SidePages 官网](https://jayzoou.github.io/sidepages/)。英文 [README](README.md) 为包内唯一的根目录说明文件，[中文快速开始](docs/zh-CN/quick-start.md) 随包提供。
- 中英文说明链接到对应语言的在线文档、示例、部署指南和性能实测。
- 本次仅更新文档和包元数据。运行时代码、公开 API、类型声明和依赖保持不变。

## 1.0.0

- 固定 React、Vue 和部署三个 ESM 子路径，保持 0.5 默认值与清单版本。支持原 SPA 增加静态页、纯静态站、构建时数据、动态路径和按页水合。
- 增强配置、路径、静态资源大小写与水合数据校验。修正开发及预览下保留资源目录的缺失文件处理，并扩大 Apache 和 Worker 的请求矩阵。
- 增加安装包内容、公开 API、README 快速入门、首屏指标和独立安装的验收。
- 开发环境按请求加载匹配的静态数据，隔离无关页面加载错误。SPA 支持带点路径，尊重显式拒绝 HTML 的 Accept 请求头。
- 增加 HeadOnly、缺少框架依赖的诊断、Nginx 混合站示例与中英文快速开始。
- 提供 [API 参考](docs/zh-CN/api.md) 与 [迁移说明](docs/zh-CN/migration.md)。

支持范围、实测环境和安装步骤见 [使用指南](docs/zh-CN/guide.md)。已有 Router 的自动预渲染、生产 SSR、图片优化和组件级水合均不在本版范围。性能预算是验收目标，具体测量值与原始记录在源码仓库的 docs 目录。

## 0.1–0.5

依次实现 React 基础构建、内容站、Vue 适配、选择性水合、静态部署适配与构建基准。
