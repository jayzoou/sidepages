# SidePages 1.1.0 发布冻结

[npm 1.1.0](https://www.npmjs.com/package/sidepages/v/1.1.0) · [GitHub Release](https://github.com/jayzoou/sidepages/releases/tag/v1.1.0) · [官网](https://jayzoou.github.io/sidepages/zh/)

正式包已发布到 npm。公开包的 SHA-256、SHA-512 和英文 README 与冻结记录一致。此次更新以[双语 CHANGELOG](../CHANGELOG.md)为准。

[正式验收](./validation-1.1-final.zh-CN.md) · [构建基准](./benchmark-1.1-final.zh-CN.md) · [支持矩阵](./validation-1.1-dev.zh-CN.md) · [迁移指南](./zh-CN/migration.md) · [站点实测](./sidepages-migration.md)

## 更新要点

- 可用 `entries` 显式指定 URL 与组件，也能通过 `indexNames`、`wrap`、`resolvePage` 复用已有路由、布局与元数据。`onPagesResolved` 可读取最终页面与资源映射。
- `mdx: true` 使用可选的 `@mdx-js/rollup` 编译 MDX，构建默认复用编译缓存。已有插件链可使用 `mdx: 'external'`。
- 默认静态 HTML 继续保持零应用 JS。修复重复 viewport，支持按页水合，保留 v1 部署清单。
- 大站点分批回收渲染线程。大型 Vue 文件配置项目可隔离 SSR 编译，缓存重建时可与输出清理并行。依赖主进程状态时设置 `renderBatchSize: false`。
- 确定性内容可用 `renderCache` 复用页面渲染结果。根据实际执行的依赖检查变更。环境变量或构建图外数据变化时请更新版本键。
- 兼容范围维持 Node ≥22.12、Vite ^8.4.4、React 与 React DOM 19 或 Vue ^3.5。升级前建议备份原配置、锁文件和对应产物。

## 消费端迁移

| 使用场景 | 1.1 可接管 | 仍由项目维护 |
| --- | --- | --- |
| 1.0.1 纯静态或混合站 | 保留原入口、原默认值及 manifest v1 | 对照旧路由、元数据、静态文件和部署规则 |
| 基本 MDX | 安装可选开发依赖 `@mdx-js/rollup@^3.1.0` 后启用 `mdx: true`，自动扫描、编译和缓存 | 选择 React / Vue、页面布局、数据与发布策略 |
| 已有 MDX 管线 | `mdx: 'external'` 接管页面发现与 SSR，可移除逐页中间入口文件 | 保留现有编译器、Shiki、公式、目录、历史跳转和路由 |
| 旧版 vite-react-static | 替换 CLI 构建，使用 Vite dev、build、preview。已有单页应用可共存 | 升级 Vite 与相关插件，迁移 loader 和浏览器逻辑，另选图片处理方案 |

jayzou.me 参考补丁保存在本地归档 `releases/1.1.0/jayzou-me-mdx.patch`。它展示外部 MDX 管线的适配，未包含站点依赖切换或测试专用的 `renderCache` 键。小站可先维持缓存关闭，确认输入确定性后再启用。

博客的 Vue 教程返回定位存在间歇性偏移，1.0.1 和 1.1.0 均可复现。原断言下完整重跑通过，站点正式切换前仍建议跟踪这条路径。详见[定位记录](./validation-1.1-final.zh-CN.md#迁移复查发现的滚动定位问题)。

### 版本和回退

保持现有 peer 范围。React 18 缺少 `react-dom/static`，本轮没有扩展支持。Vite 7 的纯静态入口、Vite 8.0 的测试关闭时序、Vue 3.4 的水合用例仍需独立验证。旧项目先查看 `npm ls`，协调框架与插件的 peer 范围，再通过全新安装验证。不要绕过依赖约束。

如果原有 1.0.1 项目使用默认混合模式，回退示例为恢复原框架插件以及 `pages()`。纯静态站恢复原来的 `pages({ mode: 'static' })`。有自定义配置时恢复原文件。同步恢复匹配的锁文件、路由规则、清单、HTML 和静态资源。保留旧的带哈希资源，避免已缓存 HTML 失效。已经采用 1.1 专有选项的站点同时恢复旧的入口生成逻辑。

## 冻结内容与复现

- 根包、锁文件和官网均固定为 `1.1.0`。三个 ESM 入口、运行时和类型与 rc.4 一致。单一生产依赖 `parse5`。原生 MDX 编译器是可选 peer。
- 本机归档 `releases/1.1.0/sidepages-1.1.0.tgz`，43 个文件，压缩 48,937 B（47.79 KiB），展开 130,021 B。SHA-256 为 `aca1ec5f9e883eefce64633d52ea23261197530e962efc216dc3a81a4e16cc4f`。见[包记录和首屏样本](./results/release-1.1.json)。
- 以此包为唯一发布输入。包内文件发生变化时重新打包，更新散列、官网锁文件和测量结果，重新执行安装与迁移测试。避免从另一个工作目录重新打包后直接发布。
- [官网验证](../website/VALIDATION.md)使用本地缓存里的同一归档。官网版本、源码和示例链接由 [website/package.json](../website/package.json) 派生。发布前按[官网说明](../website/README.md)初始化缓存。博客在排除私密配置的独立目录里使用本地包，不修改工作站点的锁文件。

在同一份源码、匹配的 Chromium、本地 Apache 和 Nginx 环境中复验。基准单独串行运行，避免其他测试争用 CPU 和磁盘。下列命令均不执行发布。

```sh
npm ci
npm run release:check
npm run test:scale
npm run test:nginx
npm run test:versions
npm run bench -- 10,100,1000,10000 5
npm run bench -- 10000 5 vue vue-file-incremental
(cd releases/1.1.0 && shasum -a 256 -c SHA256SUMS)
```

补验 Windows 时，在装好 Node 22.12+ 和 npm 10 的原生环境执行 `npm ci`、`npm run test:portable` 和 `npm run build:examples`。关注子进程交接、失败恢复和临时文件清理。当前基准的进程树采样依赖 Unix 的 `ps`。

## 发布与上线复核流程

1. 核对待合入改动和标签对应的源码。确认目标版本在 Registry 可用、发布权限和 dist-tag 正确，复核 tarball 散列。仅在明确授权后发布已冻结的归档。
2. 在独立空缓存核对 Registry 的版本、tarball、SHA-512 integrity、依赖和安装结果。若不一致，停止后续上线，保留本地证据并调查差异。
3. 对应提交创建 `v1.1.0` 标签与 Release，检查中英文 README、示例、API、迁移和基准链接。官网工作流在 main 上自动触发，先确认 npm 包和标签可访问，再上线官网。发布前锁文件中的 URL 仅表示目标地址。
4. 部署后运行 `npm run test:live` 和 `npm run test:live -- webkit`。检查同页语言切换、canonical、alternate、404、示例、水合、缓存及实际域名的 Lighthouse。单独确认 npm 网页的 README 渲染和跳转。遇到 403 记录为未验证。
5. 博客正式切换单独进行。在保留旧输出的分支使用正式依赖和适配补丁，按[迁移说明](./sidepages-migration.md)重跑全站验收。上线失败按上文恢复配套产物。
