# SidePages 0.1.0 本地验收记录

范围对应[设计文档](sidepages-design.zh-CN.md)的 T01–T05。环境为 macOS arm64、Node 22.22.2、npm 10.9.7、Vite 8.4.4、React 19.3.1、React Router DOM 7.18.8、Playwright Core 1.65.1 配套 Chromium。React Router 仅供示例和测试使用。

| 检查 | 本次结果 | 复核入口 |
| --- | --- | --- |
| 配置、路由、开发与预览 | 24 项通过，含 12 条路由判定、边界条件、真实 GET 和 HEAD、冲突失败、增删页面、中文 URL、CSS Modules 和资源隔离 | `npm test` |
| 浏览器 | 4 项通过。开发与预览中计数器、刷新、懒加载、文档往返均正常。两组相反页面顺序下共享样式均生效。静态生产页直接访问未请求脚本，博客禁用 JS 后可导航 | `npm run test:browser` |
| 纯静态产物 | 2 个 HTML、1 个 CSS、1 份路径清单、0 个 JS 文件 | `npm run build:examples` 后查看 `examples/static-blog/dist/` |
| 混合产物 | SPA 入口及懒加载脚本保留，帮助和错误页面独立，三者共用同一个 CSS 文件 | `examples/react-hybrid/dist/sidepages.json` 和对应 HTML |
| 编译次数 | 集成样例每次构建 1 次客户端编译和 1 次静态站 SSR 编译。SSR 仅使用页面输入，SPA 的顶层浏览器访问不影响静态构建 | `tests/integration.test.mjs` |
| 包与依赖 | 在系统临时目录独立安装、类型解析、构建、HTTP 预览和无 JS 打开均通过。仅 1 个直接生产依赖 parse5。未安装 Vue、Router 或 sharp | `npm run test:package` |

一次干净消费者样例测量中，npm 压缩包 12,958 B，解压 36,190 B。单个静态页的 Vite 构建耗时 67 ms，输出 HTML 162 B。计时覆盖调用构建到构建完成，不含安装、启动 Node、类型检查和预览。这是一次功能测试的样本，不用于推算大型网站耗时或宣称性能优势。

## 尚未覆盖

- 仅验证本地 Vite 服务，未在外部平台配置重写或发布 npm 包。上线需重放 R01–R12。
- 未做跨浏览器、跨系统、全版本兼容矩阵、千页压力、SPA 首屏增量和冷启动 FCP/LCP 对照实验。
- 第一版使用 Vite SSR 的资源元数据和按页隔离的临时模块目录。大规模构建时需评估模块缓存、文件系统和进程峰值内存。
- 未实现后续版本的动态数据接口、Vue 适配器、页面水合和已有 Router 路由预渲染。
