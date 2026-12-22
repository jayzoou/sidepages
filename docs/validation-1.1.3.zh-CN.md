# SidePages 1.1.3 开发环境兼容性验收

本版修复 Vite 启动时漏掉文件新增事件后持续返回 404 或显示原 SPA 的问题。React 和 Vue 均验证了下一次访问即可读到正确正文，无需重启开发服务器。

## 问题与修复

Vite 已开始处理 HTTP 请求时，目录监听仍可能在初始化。首次访问不存在的页面会缓存当时的路由表。如果此时新增文件，文件监听可能没有发出 `add`。单靠延长轮询时间不能使旧表失效。混合模式尤其容易漏检，服务器可能一直返回 200，内容却是原来的 SPA。

在同一台 Ubuntu 虚拟机里，用 1.1.2 的运行代码重跑新增用例，React 和 Vue 都复现了四种失败。包括启动即写入、纯静态站旧 404、混合站旧 SPA 回退和首次访问后才创建页面目录。

- [开发中间件](../src/core/server.ts)在返回缓存的 404 或 SPA 前复查可能新增的页面。显式入口模式下，并发请求共享进行中的枚举。新路径出现时，使用同一次枚举的结果重新生成路由表。异步等待期间若原表已失效，请求会改用新表。
- [目录扫描](../src/core/pages.ts)记录扫描前的目录修改时间，包括尚未创建的页面根目录。未命中固定页面时，只读取与请求路径匹配的目录时间，覆盖动态目录。目录有变才重新扫描。
- 不启动额外的定时器或文件监听器。普通资源、Vite 模块和代理继续走原处理流程。独立 SPA 前缀和缓存中已有的固定页面跳过额外枚举。新页面的发现不要求 SPA 整页刷新。

## 回归与复测

[入口测试](../tests/entries.test.mjs)保留原生文件监听，首次 404 后立即写入。下一次请求必须直接返回 200 且正文匹配，不再接受缺少事件时重启后恢复。另用 `server.watch = null` 确定性模拟漏事件，验证子路径、跳转和查询参数、删除、异步并发、失败恢复、动态目录和 SPA 专用前缀。

[浏览器测试](../tests/browser.mjs)在一个标签页保留未提交的草稿。另一个标签页先显示 SPA，新增文件后刷新显示文章，删除后刷新回 SPA。检查原标签页 URL、导航次数、草稿内容和页面异常。

Linux 使用本机隔离运行的 Ubuntu 24.04 ARM64，内核 6.8.0-147-generic。项目复制到虚拟机 ext4 磁盘，使用原生文件监听。macOS 也在原生文件系统运行。两边使用 Node 22.22.2、Vite 8.4.4、React 19.3.1 和 Vue 3.5.48。

[验收数据](results/compatibility-1.1.3.json)分套件记录。两个平台各自的完整结果如下，部分场景有重叠。

| 套件 | React | Vue |
| --- | ---: | ---: |
| 核心功能 | 97/97 | 71/71 |
| Chromium 浏览器 | 17/17 | 16/16 |
| Apache | 6/6 | 6/6 |
| Nginx | 2/2 | 2/2 |
| 相邻页面开启水合后的文章 | 1/1 | 1/1 |
| 本地压缩包独立安装 | 84/84 | 87/87 |
| 较早的框架版本 | 48/48 | 48/48 |

- Linux 最终专项涵盖启动新增、监听生效后的增删、纯静态和混合模式漏事件、首次请求后新建页面目录。每个框架运行 20 轮，每轮 5 项。40 次真实启动中有 13 次在收到响应时还没观察到文件事件，均返回 200 和预期正文。这是特定环境的样本，不能外推为发生概率。
- 两个平台各完成 6 个示例的类型检查、构建和浏览器用例。较早版本使用 React 19.1.2 和 Vue 3.5.27。另在 macOS 上为浏览器测试临时切换 Playwright 引擎，WebKit、Firefox 在两个框架下各通过 8 项，涵盖资源、自定义入口、草稿、热更新及 MDX 水合。
- 与 1.1.2 对照，六个示例的 44 份构建产物和包内 6 份类型声明逐字节一致。另在临时官网副本中固定 1.1.2 展示元数据，仅替换运行文件，两次生成的 64 份文件完全相同，覆盖 46 个可索引页面。Chromium 验证了禁用脚本、计算器和 SPA 深链接、刷新、状态恢复。
- 压缩包总计 43 个文件。macOS 为 50,601 B，Ubuntu 为 51,120 B。Node 链接的 zlib 版本不同，去掉 gzip 后 tar 数据逐字节一致。两者均在 50 KiB 内，Linux 余量只有 80 B。

复测时安装锁定依赖、Chromium、Apache 和 Nginx，使用 `npm run release:check`、`npm run test:nginx`、`npm run test:versions`。Linux 的 Nginx 使用 `NGINX=/usr/sbin/nginx`。快速重跑启动专项可使用以下命令。

```sh
npm run build
for fw in react vue; do
  SIDEPAGES_FRAMEWORK="$fw" node --test --test-reporter=spec \
    --test-name-pattern='entries created during startup|missed add replaces|unwatched directory|watched sources appear' \
    tests/entries.test.mjs || exit 1
done
```

## GitHub Actions 发布前验证

[Linux x86-64 工作流](https://github.com/jayzoou/sidepages/actions/runs/51173580564)在[候选提交](https://github.com/jayzoou/sidepages/commit/084aec4a1431108aca0f4e526c37b8828edfd66b)上执行。任务先核对 `uname -sm` 为 `Linux x86_64`，再对 React 和 Vue 各跑 10 轮启动专项，共 100 项全部通过。20 次冷启动中，React 有 7 次、Vue 有 10 次在响应时尚未观察到文件事件，全部返回 200 和预期正文。

类型检查、核心功能、Chromium、Apache、Nginx 和独立安装全部通过，分项数量与上表相同。Linux x86-64 生成的压缩包为 51,120 B，SHA-256 与 Linux ARM64 一致。工作流在推送 `codex/release-*` 分支或手动触发时执行额外的重复测试和独立安装检查。

## 发布后复验

[npm 正式包](https://www.npmjs.com/package/sidepages/v/1.1.3)和 [GitHub Release](https://github.com/jayzoou/sidepages/releases/tag/v1.1.3) 均已标为最新版本。标签指向通过 Linux 检查的 `084aec4`。公开下载地址短暂缓存了 404，恢复后从标准地址下载的文件与发布前验收包、标签源码重新构建的包逐字节一致。[发布记录](results/release-1.1.3.json)包含 SHA-256、npm 完整性校验值和包体积。

从空缓存安装公开版本后，独立的 React 项目通过 84 项，Vue 项目通过 87 项，双语 README 的 6 个快速上手示例全部通过。标签源码重新执行了完整发布检查、Nginx 和较早框架版本测试。两套 SPA 审计记录与发布前一致。官网按锁文件重新安装，43 个文件与公开压缩包逐一匹配，构建检查覆盖 46 个可索引页面和 2,597 处引用。

## 剩余风险

- **回调开销**。默认混合模式下，未命中的 HTML 请求可能实际属于原 SPA。无法单从 URL 确定入口时，会额外调用一次 `entries()`。回调应轻量、可重复执行。若应用本来就有独立前缀，可设置对应的 `spa.scope`。额外检查失败时混合模式会警告并保留已有回退。首次枚举、构建和纯静态模式仍应暴露配置错误。
- **恢复边界**。恢复发生在下一次文档请求。若文件监听完全无事件，已打开的标签页不会自动跳转到新页面。目录模式依赖文件系统报告目录修改时间，未覆盖保留时间戳的同步工具和网络盘。外部 API 数据更新、同一路径换源、文件内容修改仍需正常监听或显式刷新。
- **接入边界**。回归覆盖 Ubuntu ARM64、Linux x86-64 和 macOS，未在 Windows 或外部业务生产环境运行。与 1.1.2 对照的 [SPA 审计](../tests/spa-audit.mjs)除版本号外结果一致。同名路由、接管导航的 Service Worker 和关闭 CSS 拆分后的全局样式，仍需按[接入建议](validation-1.1.2.zh-CN.md#接入前仍要检查)单独验证。
