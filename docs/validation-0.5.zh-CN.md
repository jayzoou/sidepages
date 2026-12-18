# SidePages 0.5.0 部署与验收

按[设计文档第 5、6 节](sidepages-design.zh-CN.md#roadmap)执行。R01–R12 已通过私有远程托管和独立 Apache 的 HTTP 回放。G01–G08 通过本地测试及打包后的独立安装验证。环境为 macOS arm64、Apple M5 Pro、64 GiB 内存、Node 22.22.2、npm 10.9.7、Vite 8.4.4、TypeScript 5.9.3 和 Playwright Core 1.65.1 配套 Chromium。当前目录未初始化 Git，构建基准原始记录包含代码与锁文件 SHA-256。

## 兼容矩阵

| 环境 | 本轮覆盖 | 结果 |
| --- | --- | --- |
| React 19.3.1、React DOM 19.3.1、@vitejs/plugin-react 6.3.1、React Router DOM 7.18.8 | 混合站、无 Router 的 SSG、动态路径与水合 | 通过 |
| Vue 3.5.48、@vitejs/plugin-vue 6.1.2、Vue Router 4.6.5 | 混合站、无 Router 的 SSG、动态路径与水合 | 通过 |
| Vite 开发和预览 | 真实 HTTP、API 上游、根路径和 /site/ | 通过 |
| Apache 2.4.67（macOS 独立 httpd） | 生成 .htaccess，复制生产文件到独立文档目录，启动真实 Apache，含两套 Router 和计算器 | 通过 |
| ChatGPT Sites 私有站点，Cloudflare Worker | 实际 HTTPS、静态产物映射、GET/HEAD 请求矩阵、SPA 刷新、无 JS 阅读 | 通过 |
| Nginx、其他云平台、对象存储、其他框架版本和浏览器 | 保留原博客 Nginx 示例，未做这些组合的实机验证 | 未验证 |

## 线上及 Apache 请求

私有站点只部署合成用例与最小路由模块。未上传 SidePages 仓库或业务数据。托管站点源码提交为 `5e184be145e9f8b3ce44ff56f3784a06e2f7ccc8`。Worker 按清单选择预先构建的文件，页面不执行生产 SSR。五组互斥根路径配置通过测试专用请求头 X-SidePages-Case 隔离，组合为每个框架的 A、B、C、D、sub。普通浏览器访问默认显示 React A，/site/ 使用 React sub。

| 案例 | 检查 |
| --- | --- |
| R01–R06 | 根 SPA、保留查询的深链接、静态帮助、308、定制 404、缺失 JS |
| R07–R08 | 静态首页优先，登录回退到 __spa.html |
| R09–R10 | /app/settings 返回 SPA，/apple/ 返回 404 |
| R11 | 无 SPA 的站点遇到未知路径返回 404 |
| R12 | /site/help/、CSS、SVG 均可用，前缀只出现一次 |

另测 index.html 规范化、API 排除、中文 slug、无扩展名文件、非 HTML 请求和缺失 CSS。各环境每套框架各 28 条路径检查，每条执行 GET 与 HEAD 两次，共 56 条响应记录。两种托管合计 224 条，不计附加资源与浏览器导航。核对重定向目标、查询串、响应类型和 HEAD 空正文。Apache 可能把 Location 写成同源绝对 URL，中文编码中的十六进制字母可能为小写。断言仅统一这些等价形式。线上通过 Chromium 获取初始响应并跟随 308 验证最终页面。记录中的 bytes 是所读正文长度，308 仅计初始响应，不作带宽基准。

- 远端原始记录见 [React](results/sites-react-1797626097949.jsonl)、[Vue](results/sites-vue-1797626118895.jsonl)。登录保护下的自动化回放只向获准站点发送验证头，日志不保存凭据。初次 Node HTTP 请求遇到 Cloudflare 403，见[原始记录](results/sites-react-1797625924721.jsonl)。换用获准的浏览器测试后通过，包括深链接刷新和禁用 JS 读取帮助页。
- Apache 原始记录见 [React](results/apache-react-1797626189059.jsonl)、[Vue](results/apache-vue-1797626191712.jsonl)。首轮严格字符串比较因百分号编码大小写失败，保留[原始记录](results/apache-react-1797625893898.jsonl)。另用 Chromium 在 /site/ 下验证持久化计数、懒加载设置、帮助页、费用计算器和静态页零脚本。
- 远端运行合成路由用例。完整计算器、登录对照、千页压力和限速性能数据在本机测量，无线上真实业务流量。静态托管商需要明确支持重写、308 和 404 语义。仅将 dist 上传到有自动 SPA 回退的文件服务不能保证正确结果。

## 回归与包体积

| 命令 | React | Vue |
| --- | ---: | ---: |
| [npm test](results/test-1797626263.log) | 43/43 | 19/19 |
| [npm run test:browser](results/test-browser-1797626273.log) | 11/11 | 10/10 |
| [npm run test:package](results/test-package-1797626294.log) | 28/28 | 29/29 |
| npm run test:deploy | 6/6 | 6/6 |
| [npm run test:paint](results/test-paint-1797626287.log) | 1/1 | 1/1 |

不同命令复用测试，不宜直接相加。类型检查、格式检查和[三套示例构建](results/build-examples-1797626261.log)均通过。实际 npm 包 26,866 B（约 26.2 KiB），解压后 81,038 B。唯一直接生产依赖 parse5，传递依赖 entities。Vite 是必需 peer，两套框架为可选 peer。隔离消费者分别先不安装 Router，验证类型、默认静态站和选择性水合，再安装各自的 Router 重跑公共用例。

- G01、G02、G04、G05 通过。纯静态博客生成四页、零 JS。未选中页面没有应用脚本、水合数据或预加载。共享异步样式、Vue scoped CSS、资源路径、禁用 JS 后正文和链接均可用。构建校验清单文件、SPA 回退、入口和常见本地静态资源引用，缺失图片测试按预期失败。
- G03、G08 通过。独立安装样本中仅增加静态博客的登录样例，两个框架首屏增量均为 0 B。增加水合计算器后，Router 控制台相对同源码 Vite 的首屏脚本分别增加 React 709 B、Vue 146 B。计算器相对同组件手写水合分别增加 438 B、120 B。均按浏览器脚本响应体逐文件 gzip 汇总，低于 1 KiB 预算。另有 22 B 内嵌 JSON。挂载一次，交互正确，无水合警告或未处理异常。
- G07 通过。未发现数据模块、未选框架、测试密钥进入页面脚本或映射。可选部署入口不引入 Router、图片编解码库或原生二进制。水合 props 仍全部对访问者公开。
- 限速文章与手写 HTML 每组 5 次冷启动，均为 4,419 B、两次请求、0 B 脚本，FCP/LCP 中位数均 200 ms，CLS 均为 0。下行 4 Mbps、上行 1 Mbps、延迟 80 ms、CPU 降速四倍。逐次结果见上表 paint 日志。

## G06 构建基准

见[分组中位数和范围](benchmark-0.5.zh-CN.md)。动态模板及独立组件各使用约 4 KiB 正文、唯一标题和共享样式。每轮新进程及新目录首次构建记为冷，同一进程与目录再次构建记为暖。未清空操作系统文件缓存。每组 10、100、1,000 页冷暖各五次，1,000 页另复测五次。额外对万页各做一次冷暖压力观察。每次校验 HTML 数量、标题、正文、清单、无脚本和编译次数。所有成功样本均只编译一次客户端、一次 SSR，0 缺页、0 错页。

构建计时从调用 Vite 至返回。原始 JSONL 记录客户端构建、扫描、SSR 编译、数据展开、渲染、HTML 组装与写出阶段，阶段总和不含全部初始化及临时目录清理。每 100 ms 通过 ps 采样工作进程及后代 RSS 总和，包含紧随构建的产物复核，短峰值可能漏采，共享内存可能重复计算。首次归档产物统计可能计入 macOS 目录元数据，复测已排除 .DS_Store。

首次万页 Vue 独立组件测试清理临时目录遇到 ENOTEMPTY，见[失败样本](results/bench-1797625831908.jsonl)。在构建清理阶段增加有限重试后，两框架的全部八次万页构建通过。万页独立组件的暖构建峰值约为 React 2.37 GiB、Vue 3.31 GiB。规模较大时要为进程内缓存与大量模块预留内存，优先让同类内容复用动态模板。



### 千页复测与对照

[0.4 隔离安装](validation-0.4.zh-CN.md)中 Vue 独立组件的单次耗时为 2,373 ms。本轮隔离安装单次为 3,257 ms。独立基准首轮冷构建中位数 2,812.5 ms，较历史单次样本高 18.5%，按 15% 提示线复测后为 2,701.5 ms，高 13.8%。0.4 缺少同条件多轮数据，无法据此确认跨版本耗时变化。

为检查新增开销，在 0.5 临时副本中关闭资源审计和阶段计时，保留相同的清理重试。用相同的 Vue 千页独立组件输入，轮换先后顺序，各运行五次新进程构建。[对照记录](results/vue-control-1797626454971.jsonl)中关闭两项时中位数为 2,709 ms，开启时为 2,554 ms，十次整组 HTML 的 SHA-256 均相同。此次未观察到这两项检查带来稳定的额外耗时。对照仅用于排查本版新增开销。

## 重放命令

在项目根目录运行 `npm ci`，按需安装匹配的 Chromium。使用 `npm run typecheck`、`npm run format:check`、`npm run build:examples` 以及上表各命令。Apache 测试默认使用 macOS httpd，也可通过 HTTPD、HTTPD_MODULES、HTTPD_MIME 指定程序、模块目录和类型文件。测试服务器仅监听回环地址，使用临时配置和独立文档目录，不改动系统站点。

```sh
npm run bench -- 10,100,1000 5
npm run bench -- 1000 5
npm run bench -- 10000 1
node tests/summarize.mjs docs/results/bench-1797625721719.jsonl docs/results/bench-1797626330889.jsonl docs/results/bench-1797626044568.jsonl
```

每次基准生成新文件，汇总时替换为目标文件名。基准脚本需要可用的 Unix ps。Vite 插件通过 Node diagnostics_channel 的 `sidepages:build` 通道提供阶段名和毫秒数，不写入浏览器脚本或额外的生产数据文件。产物报告沿用 `sidepages.json`。

[矩阵](../tests/matrix.mjs)和[重放器](../tests/replay.mjs)为不同托管环境共用。[合成站点生成器](../tests/worker-fixtures.mjs)分别在 SIDEPAGES_FRAMEWORK=react 和 vue 时接收一个目标 JSON 路径。[打包器](../tests/worker-build.mjs)依次接收这两个 JSON 路径和测试 Worker 输出文件路径。仅打包测试用例生成的文件。发布流程与 npm 测试分开。

[线上回放](../tests/remote.mjs)接收已获授权的私有站点 HTTPS 源和新 JSONL 输出路径，分别设置相同的两个 SIDEPAGES_FRAMEWORK 值。通过受保护的标准输入管道提供当前站点的授权令牌，不要把令牌放进命令行、日志或脚本。自动化只访问指定源，不放宽站点访问范围。线上操作不会随 npm test 自动执行。
