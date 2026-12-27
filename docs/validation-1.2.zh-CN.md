# SidePages 1.2.0 正式版验收

[npm 插件](https://www.npmjs.com/package/sidepages/v/1.2.0) · [GitHub Release 与 CLI](https://github.com/jayzoou/sidepages/releases/tag/v1.2.0) · [检查器用法](check-routes.zh-CN.md) · [安装包记录](results/release-1.2.0.json) · [候选版实测](validation-1.2-rc.zh-CN.md)

本次从 [659869c](https://github.com/jayzoou/sidepages/commit/659869cc817c642403bbe7a0194490903dbd9243) 发布。与最终候选提交 [e40e626](https://github.com/jayzoou/sidepages/commit/e40e626cac537adb822c0d05543c9a5181da83ad) 相比，更新了版本、变更记录和文档，插件及检查器的执行逻辑和测试保持不变。npm 仅发布 `sidepages`。单文件检查器与 SHA256SUMS 通过 GitHub Release 分发。

## 对既有 SPA 的影响

- 对照 1.1.3 的安装包，21 份 JS 中只有 `core/server.js` 变化。Vite 开发和预览时，缺失的文档路径带点也可返回自定义 404 正文。6 份声明与六个示例的 44 份生产文件逐字节一致。插件保留三个导出入口、清单 v1 和原运行时依赖。
- React 和 Vue 的 SPA 专项审计均与最终候选结果一致。覆盖原生 Vite 和混合模式的开发、预览、资源导入、路由、刷新、样式和草稿状态。
- 检查器需要项目提供关键 URL。对异步页面，请提供能代表业务就绪的选择器和能区分页面的正文断言。表中遗漏的地址、登录后流程、跨文档状态和 Service Worker 升级仍需项目自己测试。

## 发布包与跨平台检查

本机使用 macOS arm64、Node.js 22.22.2、npm 10.9.7，结果与 [Linux x86-64 和 Windows 检查](https://github.com/jayzoou/sidepages/actions/runs/51197883564)的对应套件一致。下表按套件计数，安装测试和版本矩阵会重复测试部分场景。

| 检查 | React | Vue |
| --- | ---: | ---: |
| 核心测试 | 112 | 86 |
| Chromium 浏览器 | 24 | 23 |
| 首屏绘制 | 1 | 1 |
| Apache | 6 | 6 |
| Nginx | 2 | 2 |
| 隔离项目安装 | 85 | 88 |
| React 19.1.2 或 Vue 3.5.27，Vite 8.4.4 | 48 | 48 |

- Linux 启动时文件发现测试每个框架各 10 轮，每轮 5 项。Windows 在含空格目录离线安装私有 CLI 包，对两套生产构建各检查 6 个 URL。Windows 未执行完整浏览器套件。
- 正式 npm 压缩包 50,418 B，解包后 135,272 B，共 43 个文件。Linux 重新打包为 50,928 B。不同环境的压缩结果有差异，公开下载的归档以实际发布文件为准。
- 单文件检查器为 184,259 B，SHA-256 为 `f0e16bd32babf6803cc08e3a1d716ad545c40e5e91fc73508bd61bdbc078af7b`。下载并校验后可独立检查构建和 HTTP 响应。浏览器模式需要项目另行安装 Playwright Core 和 Chromium。

## 发布后实测

npm 的 `latest` 指向 1.2.0。发布期间，常规下载地址曾命中缓存的 404，缓存过期后直接下载成功。公开包的 SHA-512、文件数、解包大小、README 和压缩包字节均与发布前一致。再次从正式提交导出干净源码，按锁文件安装并重跑全量测试、Nginx 和版本矩阵，两个归档和单文件 CLI 均可逐字节复现。

[官网](https://jayzoou.github.io/sidepages/zh/)的依赖和锁文件指向 npm 正式版，三种浏览器的本地回归结果见[官网验收](../website/VALIDATION.md)。部署后由 [Website 工作流](https://github.com/jayzoou/sidepages/actions/workflows/pages.yml)检查发布版本、页面、计算器与 SPA。

从 npm 下载正式包，用相同输入、目录和依赖分别运行 1.1.3 与 1.2.0。以下项目是公开项目的隔离适配副本，使用本地服务器模拟交付，没有改动第三方生产站点。

- **useThisHook，React**。三组对照构建的 76、76、72 份文件分别一致。正常样本 60 条通过。刻意关闭四页水合时，正文仍出现，复制和主题切换失效，检查器准确报告四页。把指南页改送 SPA，HTTP 200 仍被识别为错页。
- **TubeSavely，Vue**。跨目录构建时资源名存在差异。固定工作目录后，两组的 28 和 49 份文件分别一致。每组 9 个 URL 均通过。让 YouTube 页返回 TikTok 页后，检查器在 200 响应中只报告该错页。
- **回归对照**。从 [GitHub Release](https://github.com/jayzoou/sidepages/releases/tag/v1.2.0) 重新下载两份附件，逐字节核对。单文件 CLI 的 10 组离线和 9 组 HTTP 实验与候选版结果一致。五组项目在 390、1280 像素下的交互结果也与候选版一致。包含已知失败的负例，详见[候选版实验说明](validation-1.2-rc.zh-CN.md)。

## 1.2.0 发布后的维护

以下记录保留当时的状态。后续的短路径提示、MDX 快速编辑修复及安装包复验见 [1.2.1 正式版验收](validation-1.2.1.zh-CN.md)。

官网仍使用 npm 1.2.0，公开包大小仍为 50,418 B。下面的样包只用于测试。插件源码、声明接口、依赖和单文件检查器没有变化。官网的 [503 取证与内容复验](../website/README.md#遇到异常时)仅在官网测试中执行，不会改变业务项目的请求行为。

- 在仓库根目录运行 `node scripts/pack.mjs` 生成本地样包。`npm run test:package` 和 `npm run release:check` 复用同一打包步骤。直接运行 `npm pack` 仍包含完整历史，后续发布应使用经过验收的归档。
- 打包时只在临时目录精简变更记录和两份迁移指南的早期章节，保留对应版本的全文链接。两份接入指南更新了本地打包命令。仓库和官网保留完整迁移文档。压缩包达到 48 KiB 时预警，超过 50 KiB 则失败。
- macOS arm64 的样包为 47,473 B，仍有 43 个文件。对照正式包，21 个 JS 文件、6 个类型声明逐字节一致。六个示例的 44 个产物也一致。
- 用相同目录和依赖复查上文的 React 和 Vue 项目。五组构建与 1.2.0 的基线一致，10 组离线检查、9 组 HTTP 检查和 10 组交互对照符合预期。两处刻意注入的 HTTP 200 错页均被检出。
- [兼容性工作流](../.github/workflows/compatibility.yml)在 Linux x86-64 运行完整回归，在 Windows 验证含空格路径的 CLI、直接打包和两个框架的隔离安装。两个系统还要通过[官网构建和浏览器故障注入](../website/VALIDATION.md)。
