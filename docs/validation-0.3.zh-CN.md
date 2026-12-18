# SidePages 0.3.0 本地验收记录

按[设计文档第 6 节](sidepages-design.zh-CN.md#acceptance)执行 0.3 对应的 G01–G07。验证环境为 macOS arm64、Node 22.22.2、npm 10.9.7、Vite 8.4.4、Playwright Core 1.65.1 配套 Chromium。两个框架使用同一份 SidePages 压缩包。

| 消费者 | 框架 | Vite 插件 | 混合站另外安装 |
| --- | --- | --- | --- |
| React | React 和 React DOM 19.3.1 | @vitejs/plugin-react 6.3.1 | react-router-dom 7.18.8 |
| Vue | Vue 3.5.48 | @vitejs/plugin-vue 6.1.2 | vue-router 4.6.5 |

## 复现与断言结果

在仓库根目录执行 `npm ci`。如本机缺少 Chromium，先运行 `npx playwright-core install chromium`。隔离安装需要 npm 缓存或网络。

| 运行命令 | 覆盖与结果 |
| --- | --- |
| `npm run typecheck` | 通过，含核心声明、React 博客、Vue SFC 和数据模块 |
| `npm run format:check` | 通过 |
| `npm run build:examples` | React 混合站、纯静态博客、Vue 混合站均构建成功 |
| `npm test` | React 35/35，Vue 11/11。保留原有 React 断言，跨框架共用 HTTP、数据隔离与千页检查 |
| `npm run test:browser` | React 8/8，Vue 7/7，覆盖根目录和子目录 |
| `npm run test:package` | 两次独立安装、类型解析、无 Router 构建和预览通过。添加各自 Router 后 React 17/17，Vue 18/18 |

隔离安装会重跑部分仓库测试，数量不能直接相加。公共断言见 [HTTP 和数据](../tests/contract.test.mjs)、[千页构建](../tests/scale.test.mjs)、[浏览器](../tests/browser.mjs) 和 [压缩包安装](../tests/package.mjs)。[Vue 专项](../tests/vue.mjs)还验证并发开发请求间的应用状态、SSR 上下文和标题隔离，异步 setup 报错及不支持的 Teleport 目标。

## G01–G05 静态页与 SPA

- G01、G02 通过。生产预览逐页直接打开两套混合示例的清单 URL，应用脚本请求为 0，静态文档无 script 或 modulepreload。两个框架的纯静态测试均输出 0 个 JS 文件。开发环境含 Vite 客户端。
- G03 通过。检验深链接、计数器交互、刷新持久化、设置页懒加载、进入帮助页和浏览器后退。另用登录样例对照相同源码启用插件前后的首屏脚本。独立安装最终一轮的 React 样例为 128,318 → 128,318 B gzip，Vue 为 37,224 → 37,224 B gzip。两者增量均为 0 B。数字取自浏览器实际加载的 JS 响应体重新压缩，取值只适用于该样例。
- G04 通过。两种页面顺序均验证专属颜色和共享异步组件的计算样式。Vue 帮助页额外检查 scoped CSS。两套 Router 均在 `/` 与 `/site/` 下跑开发和预览导航，HTTP 检查 CSS 与 SVG 可访问。
- G05 通过。R01–R12 在开发与预览服务分别请求 GET 和 HEAD，核对状态、Location、查询参数、响应正文、静态首页和 404。禁用 JS 的纯静态站能往返首页与文章。Vue 帮助中心由固定首页、两条动态路径和自定义 404 组成。

## G06 构建规模

下表取自最终一轮安装后测试，测试文件串行执行。每页约 4 KiB 正文，逐页检查清单、标题、内容与共享样式。每组生成 1,000 个 HTML 和 0 个 JS 文件。耗时仅覆盖 Vite 构建，不含创建输入和逐页检查。

| 框架 | 输入 | 缺页 / 错页 | 客户端 / SSR 编译 | 单次耗时 |
| --- | --- | --- | --- | ---: |
| React | 一个动态模板 | 0 / 0 | 1 / 1 | 1,236 ms |
| React | 1,000 个独立组件 | 0 / 0 | 1 / 1 | 2,128 ms |
| Vue | 一个动态模板 | 0 / 0 | 1 / 1 | 1,337 ms |
| Vue | 1,000 个独立组件 | 0 / 0 | 1 / 1 | 2,649 ms |

动态模板还检查只枚举一次与模块状态隔离。Vue 插槽在正文周围生成片段注释，独立组件断言忽略这两个标记后比对完整文章内容。仓库内可执行 `npm run test:scale` 单独复测。

## G07 数据与依赖

- 实际 npm 压缩包为 19,224 B（约 18.8 KiB），解压后 57,132 B。含 README、许可证和两个类型入口，无示例、测试、临时构建目录或原生二进制。唯一直接生产依赖为 parse5，传递依赖为 entities。Vite 为必需 peer，React、React DOM 和 Vue 为可选 peer。
- 在仓库外的两个临时目录中分别安装。先检查无 Router、另一框架、sharp 或 Playwright，验证类型、两种数据入口、HTTP 预览和禁用 JS 的文件直读。再安装各自的 Router 和浏览器测试工具，再次检查另一框架未安装，运行前述公共测试。
- 两套测试均扫描构建输出中的 HTML、JS、源映射和清单。未发现测试密钥、私有文件、数据加载模块或未渲染属性。客户端误导入页面数据文件时构建失败。

## 异常记录与范围

首次隔离运行时 React 开发页等待计数按钮发生一次 5 秒超时。增加请求错误记录后，独立环境复测及最终包均通过。另为两个框架各使用 5 个全新 Vite 缓存启动开发服务，计数按钮都能显示，未能复现或确认该超时原因。macOS 在清理测试目录期间写入 .DS_Store 曾导致 ENOTEMPTY，测试清理已增加有限重试。

本轮覆盖 0.3 的本地硬性门槛。未执行 10,000 页压力观察、冷暖缓存全量基准、进程树峰值内存或限速 FCP/LCP/CLS 对照。未验证其他版本组合、其他浏览器或真实托管平台。页面水合和现有 Router 路由预渲染不在本版范围。
