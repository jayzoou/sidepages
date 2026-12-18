# SidePages 1.0.0 发布候选验收

**结论**　通过 [G01–G08](sidepages-design.zh-CN.md#acceptance) 和 [R01–R12](sidepages-design.zh-CN.md#routing)。已生成并复核本地 npm 压缩包，未执行 npm 发布。私有站仅用于合成请求回放。参见 [API 定版](api-1.0.zh-CN.md)、[迁移指南](migration-1.0.zh-CN.md)、[更新记录](../CHANGELOG.md)、[构建基准](benchmark-1.0.zh-CN.md)及[与 0.5 的对照](comparison-1.0.zh-CN.md)。

## 交付物与复现环境

| 项目 | 实测结果 |
| --- | --- |
| 版本和压缩包 | `sidepages@1.0.0`，`sidepages-1.0.0.tgz`，34 个文件，31,179 B（30.4 KiB），解压后 93,425 B，压缩目标 ≤ 50 KiB |
| SHA-256 | `18fbbff5b3a46054944311bf128ad82ae45033d728aec0d2084829759d126486` |
| 依赖 | 1 个直接生产依赖 parse5，传递依赖 entities，无 optionalDependencies。Vite 为必需 peer，React、React DOM、Vue 为可选 peer |
| 系统 | macOS arm64，Darwin 27.2.0，Apple M5 Pro，18 核，64 GiB。Node 22.22.2、npm 10.9.7、TypeScript 5.9.3、Vite 8.4.4 |
| React | React / React DOM 19.3.1、@vitejs/plugin-react 6.3.1、React Router DOM 7.18.8 |
| Vue | Vue 3.5.48、@vitejs/plugin-vue 6.1.2、Vue Router 4.6.5 |
| 浏览器及部署 | Playwright Core 1.65.1、Chromium 159.0.8154.6、Apache 2.4.67、ChatGPT Sites 私有 Worker |

源码目录没有 Git 元数据。基准使用 src 下排序后的 TypeScript 文件路径与内容生成 SHA-256，锁文件单独计算，两项保存在 [JSONL 首行](results/bench-1797626740174.jsonl)。本次未变更依赖。将锁文件根包两处版本号还原为 0.5.0 后计算的哈希与历史基准相同。独立环境安装时使用本机 npm 缓存，已安装匹配版本的 Chromium。本轮未覆盖其他浏览器、操作系统、Node 最低版本、Nginx、对象存储或更多云平台。

## 新仓库与公共 API

1. 只复制源码、测试、示例、包清单、锁文件、配置、许可证与随包文档到新目录。排除原 node_modules、dist、构建临时文件与旧验收结果。[离线 npm ci](results/release-1.0-ci.log) 后执行 [release:check](results/release-1.0-check.log)。增加 HMR 用例后复跑[浏览器与安装包](results/release-1.0-hmr.log)。两轮的 tarball 哈希相同。SidePages 工作目录执行普通 `npm pack` 生成的文件与已测试包逐字节一致。
2. [安装包检查](../tests/package.mjs)比对全部文件名与体积，只允许编译模块、类型声明、许可证、包清单、README、更新记录、API 和迁移文档。安装时先不带任何 Router，React 和 Vue 分开安装，各自均不带另一套框架。以 TypeScript NodeNext 核对 [1.0 类型契约](../tests/api.ts)，检查正例、反例和不可见的内部路径。
3. [README 验收](../tests/readme.mjs)从安装后的文档提取源文件，在独立目录构建并预览两个框架的 SPA 帮助页和从零搭建的 React 静态博客。核对帮助页正文、原有控制台、两篇文章及链接、404 和静态页零脚本。
4. 把[React 混合站](../examples/react-hybrid/README.md)、[Vue 混合站](../examples/vue-hybrid/README.md)和[独立博客](../examples/static-blog/README.md)分别复制到空目录。各自初始化 package.json、安装同一 tgz 和各自所需的依赖，完成[类型检查、Vite 构建和 HTTP 预览](results/release-1.0-standalone.log)。三个项目分别生成 2、4、4 个常规静态 URL，混合站另有错误文档和 SPA 回退文件。

## 回归结果

| 命令 | React | Vue | 覆盖 |
| --- | ---: | ---: | --- |
| npm test | 49/49 | 23/23 | 文件与数据、路由、资源、配置错误、序列化、千页构建。共享单测只在 React 组计一次 |
| npm run test:browser | 12/12 | 11/11 | SPA 登录、Router、刷新和返回、无 JS、异步 CSS、水合、热更新、gzip 预算 |
| npm run test:package | 33/33 | 34/34 | 两个隔离安装环境，覆盖浏览器、路由、数据和千页回归 |
| npm run test:deploy | 6/6 | 6/6 | 五组 Apache 部署与一组真实 Router 和计算器交互 |
| npm run test:paint | 1/1 | 1/1 | 每个框架两组各五次冷启动 |

格式检查、库和三套示例的类型检查及构建通过。表中记录各套件最终结果，部分用例重复执行，不累加为唯一测试数。新增的热更新测试在 `/site/dashboard` 点击按钮后编辑临时组件，检查 React Fast Refresh 与 Vue 模板更新后文字变化、计数仍为 1、浏览器文档未替换，且静态帮助仍可用。

| 门槛 | 验证结果 |
| --- | --- |
| G01、G02 | 默认静态 HTML 无应用脚本、模块预加载和水合数据，文章页面网络脚本请求为 0，完整静态博客可执行 JS 文件为 0 |
| G03、G04 | 登录和深链接刷新可用，懒加载模块仍有效。根路径和子目录下的静态页不下载相邻页面的专用脚本，交换渲染顺序后共享异步 CSS 仍生效 |
| G05 | 动态 slug、标题、正文、链接及自定义错误页可用，禁用 JS 仍可阅读。Vite 开发、预览和两类部署覆盖 R01–R12 |
| G06 | 两个框架、两种千页输入均无错页或缺页，客户端和 SSR 各编译一次。完整分组见基准 |
| G07 | 样本中没有构建专用模块和测试密钥进入公开产物。包未强制安装 Router、未选框架、图片编解码器或原生模块 |
| G08 | 计算器仅恢复一次，原 DOM 保留，点击可修改费用，无水合警告和未处理异常。相邻文章及 404 保持静态 |

## 请求回放

部署的五组清单为 A、B、C、D 和 sub。R01–R12 之外还覆盖中文路径、无扩展文件、扩展名与无扩展名缺失资源、内部保留路径、非 HTML 请求、API 和 index.html 规范化。每个框架每个环境检查 32 项，每项各发送 GET 和 HEAD。下表共 256 条响应记录。跟随重定向、额外资源获取、浏览器导航以及重复测试未计入。

| 环境 | React | Vue |
| --- | --- | --- |
| 独立 Apache 2.4 | [64 条](results/apache-react-1797627153921.jsonl) | [64 条](results/apache-vue-1797627155697.jsonl) |
| 远程私有站 HTTPS | [64 条](results/sites-react-1797626956166.jsonl) | [64 条](results/sites-vue-1797626976319.jsonl) |

- Apache 使用生成的 .htaccess 和独立文档根目录。额外验证真实 Router 和水合计算器在 `/site/` 下运行。[早期独立部署复核](results/release-1.0-deploy.log)同样通过。
- 远程站使用原有所有者私有权限，站点提交为 `be416e62365caa90de66b21047b85a12a27b7b99`。只部署合成文件和必要的 Worker 处理器。通过请求头选择分组。验证 1.0 页标后重放两个框架的请求，检查状态、Location、查询串、MIME 类型、HEAD 空正文，以及 SPA 刷新和禁用 JS 后的帮助页。令牌仅通过内存传递。线上不运行 SSR，也未对真实业务站或业务流量测试。
- 复用[矩阵和重放器](../tests/replay.mjs)。[合成站打包及授权回放步骤](validation-0.5.zh-CN.md#重放命令)仍适用。每次使用新输出文件，单独取得站点所有者许可。常规发布检查不会上传示例或执行远程回放。

## 浏览器性能

以下脚本增量来自最后一轮隔离安装的 Chromium 实测。对实际下载的脚本逐文件 gzip 后求和，预算分别为 1 KiB。内嵌 JSON 单列，不计入外部脚本。

| 对照 | React | Vue |
| --- | ---: | ---: |
| 仅增加静态博客，相对同源码 Vite 登录应用 | 0 B | 0 B |
| 增加水合计算器，SPA 相对原版 | +710 B | +147 B |
| 计算器相对同组件手写水合 | +438 B | +120 B |
| 内嵌 JSON | 22 B | 22 B |

冷启动文章样例与手写 HTML 的生产文档逐字节相同。每个框架、每种页面各五次，交错访问、禁用缓存。下行 4 Mbps、上行 1 Mbps、延迟 80 ms、CPU 降速四倍。文档 4,419 B，每次只请求文档和 CSS，脚本 0 B。四组 FCP 和 LCP 中位数均为 204 ms，相对差异 0%，满足 10% 预算，CLS 全部为 0。逐次数据见[完整日志](results/release-1.0-check.log)。这些值仅适用于该样本和测试环境。

## 构建性能

对每个框架、动态模板与独立组件、10 / 100 / 1,000 / 10,000 页分别执行五轮冷暖构建，共 160 次。每页约 4 KiB 正文，含唯一标题和共享样式。冷构建使用新进程和目录，暖构建使用同一进程和输入，不清除系统文件缓存。计时覆盖 Vite 调用至返回。通过 Unix ps 每 100 ms 采集进程树 RSS，含产物复核，可能漏掉短峰值或重复统计共享内存。原始数据另列扫描、编译、数据、渲染、组装及写盘耗时，阶段之和不覆盖全部准备和清理工作。

| 冷构建中位数 | React 动态 | React 独立 | Vue 动态 | Vue 独立 |
| --- | ---: | ---: | ---: | ---: |
| 1,000 页 | 1.42 s | 2.28 s | 1.19 s | 2.84 s |
| 10,000 页 | 12.38 s | 22.17 s | 11.31 s | 25.76 s |

每次校验路径映射、标题、内容、HTML 数量、JS 数量与编译计数。160 次均通过。选择 0.5 首轮完整的 10、100、1,000 页各五次作为同条件历史基线。24 组中耗时中位数最大增加 14.9%，峰值内存中位数最大增加 2.7%，均未超过 15% 复测线。万页的 0.5 历史结果每组只有一次，无法作为稳定基线。

万页独立组件的暖构建进程树峰值中位数为 React 2.38 GiB、Vue 3.23 GiB。生产环境需根据规模预留内存，大型内容站优先考虑动态模板，避免维护上万个独立模块。

React 动态模板的万页首轮冷构建中位数为 12.38 s，较 0.5 单次 10.61 s 高 16.7%。暖构建为 14.07 s，较历史单次 12.58 s 高 11.8%。停止并行验收后[单独复测一对冷暖构建](results/bench-1797627710974.jsonl)，分别为 11.79 s 和 14.85 s，相对历史值高 11.1% 和 18.0%。两轮均未出现同一指标持续超过 15% 的情况。万页仅属于压力观察，保留波动记录，本次接受该差异。今后以此次五轮结果作基线，继续关注暖构建开销。

## 复现步骤

从新的源码副本运行，下列命令不会调用 npm 发布或更新私有站点。全量回归要求可用的 Apache 2.4、Chromium 和本机回环网络。macOS 使用系统 httpd，其他环境可通过 HTTPD、HTTPD_MODULES、HTTPD_MIME 指定位置。若 npm 缓存齐全，可在运行前设置 `npm_config_offline=true`。首次使用时按需安装与 Playwright Core 匹配的 Chromium。

```sh
npm ci
npm run release:check
npm run bench -- 10,100,1000,10000 5
npm run bench -- 10000 1 react dynamic
```

`release:check` 串行执行格式、类型、示例、核心、浏览器、Apache、限速和隔离压缩包测试。只有全部通过才在根目录保留已验证的 tgz。若已有内容不同的同名文件会停止，避免覆盖。长时间基准和远程回放单独执行。复核本次归档时使用下列命令。重新测量后替换为相应 JSONL 路径。

```sh
node tests/summarize.mjs docs/results/bench-1797626740174.jsonl docs/results/bench-1797627710974.jsonl
node tests/compare.mjs docs/results/bench-1797626740174.jsonl docs/results/bench-1797625721719.jsonl docs/results/bench-1797626044568.jsonl
```

比较脚本检查机器信息、工具版本、样本量、编译次数、HTML 和 JS 数量，按中位数列出差异。锁文件和代码哈希供人工核对。此处机器条件及依赖匹配，万页首轮有部分时段同时进行其他本机验收。所有原始样本保留，短时波动和单次历史数据不用于证明版本间的因果关系。

## 发布边界

本地候选已备好。未登录 npm、验证当前发布账号的包名权限、创建 Git 标签或发布到 registry。实际发布前应核对 npm 账号、包名权限及发布版本，复核待发布文件哈希，确保使用验收过的包。三个示例只使用本地包。已有 SPA Router 自动预渲染、生产 SSR、组件级水合与图片编码不在 1.0 范围内。
