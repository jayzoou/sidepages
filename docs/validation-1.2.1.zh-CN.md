# SidePages 1.2.1 正式版验收

[npm 插件](https://www.npmjs.com/package/sidepages/v/1.2.1) · [GitHub Release 和独立 CLI](https://github.com/jayzoou/sidepages/releases/tag/v1.2.1) · [1.2.0 历史记录](validation-1.2.zh-CN.md)

## 使用建议

- Windows 出现 `Windows 8.3 short path` 时，按[指南](zh-CN/guide.md)取得完整路径，重新打开终端，检查工作目录、Vite 根目录和配置路径。重新构建后再验证原 SPA 的深链接、刷新和交互。插件只发出诊断，不改变进程目录或依赖解析策略。
- 开发态请求 MDX 页面时，SidePages 在渲染前后检查源文件内容。即使大小、修改时间都没变，保存后再次请求也能更新正文。若连续三次渲染时文件都在变化，会返回错误。保存完成后刷新即可。若完全没有文件事件，已打开的标签页仍可能需要手动刷新。导入组件和外部数据仍受其自身的更新机制约束。

## 安装包

[正式包记录](results/release-1.2.1.json)包含 43 个文件、48,826 字节，解包后 129,693 字节。相较 1.2.0 发布归档减少 1,592 字节。仓库和官网保留完整文档，npm 仅缩短历史变更记录和旧版迁移说明。独立检查器仅通过 GitHub 提供。

使用 Node.js 22.22.2 和 npm 10.9.7。Homebrew 的 Node 使用 zlib 1.2.12，官方 Node 使用 1.3.1-e00f703。同一批文件分别打包得到 48,267 和 48,826 字节，解压 gzip 后完整 tar 字节相同。用官方版本重新压缩前者可逐字节复现后者。macOS 使用官方 Node，从干净源码重建并与 Linux、Windows 输出核对。

| 文件 | SHA-256 |
| --- | --- |
| `sidepages-1.2.1.tgz` | `94a5e866a31e689a6e416247d7c561f566b1a90444aa6ce491e0a655b001ad76` |
| 去除 gzip 后的 tar | `320a70646c38bebd132854a9b73de8221d3ac9856a72111c75065b6a15fc7f34` |
| `sidepages-check.mjs` | `067b1ab41e25a3f1340a2834e6d7df6bdf6d43d3b56b479afed0f636f476a25d` |

## 兼容性

[全量回归](https://github.com/jayzoou/sidepages/actions/runs/52101296991) · [Windows 路径、MDX 和真实项目](https://github.com/jayzoou/sidepages/actions/runs/52101296918)

- React 116 项、Vue 90 项常规回归，另有 47 项浏览器、12 项部署和 2 项首屏测试。安装包在隔离项目中执行 React 89 项、Vue 92 项检查。六个示例用 1.2.0 和 1.2.1 在同一目录、同一套依赖下构建，44 个生产文件和 6 份公开声明逐字节一致。
- Windows 长短路径分别验证 React 和 Vue。96 次连续编辑、32 次间隔编辑的首个响应均返回新正文。另覆盖监听关闭、同时间戳、外部编译器和布局、编译期间改稿、语法错误及恢复。
- [useThisHook](https://github.com/senthilkumar979/useThisHook/tree/d21a05d87f76ea1636a980c9afa5dddc9c23e8d3) 和 [TubeSavely-Web](https://github.com/Pixmori/TubeSavely-Web/tree/1490e8204852fd218e2de390e155f0ec9887e4c4) 使用固定提交和受控依赖，验证原版、仅注册插件、交互页和 MDX 页。完整路径下的开发、热更新、生产预览、深链接、刷新、路由往返和交互通过。未连接真实账号或后端。
- 短路径仍能复现开发页白屏。在 React 样本中，构建成功后仍可能出现重复 React 实例和 `useState` 异常。短路径组用于检验风险提示，不能据此认定短路径运行可靠。生产验收仍应使用[部署检查器](check-routes.zh-CN.md)核对正文与交互，尤其是 HTTP 200 的错页。

## 公开下载复验

npm 的 `latest` 指向 1.2.1。通过公共地址重新下载，包字节、SHA-512、文件数、解包大小和 README 均与验收结果匹配。[GitHub Release 流程](https://github.com/jayzoou/sidepages/actions/runs/52103065905)从正式标签重新构建检查器，校验 npm 包和独立脚本后附上 `sidepages-check.mjs` 和 `SHA256SUMS`。从 Release 下载两份附件核对字节，再用该脚本检查 React 和 Vue 示例，每组 6 条路由均通过。未在 npm 单独发布 CLI。
