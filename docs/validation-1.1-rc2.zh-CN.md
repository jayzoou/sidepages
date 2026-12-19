# SidePages 1.1.0-rc.2 构建性能与验收

[1.1 计划](./sidepages-1.1-plan.md) · [耗时与内存分布、原始记录](./benchmark-1.1-rc2.zh-CN.md) · [rc.1](./validation-1.1-rc1.zh-CN.md)

本地候选，未发布。优先验证 rc.1 中 React 独立组件构建的时间回退。**默认路径在五轮同轮对比的首次构建中均快于两个旧版。无改动重建和修改一页各有四轮快于对应旧版。** 对固定输入生成固定内容的项目，可以开启页面缓存。它会增加首次写入成本。

## 万页 React 独立组件

同一台 macOS ARM64 设备，Apple M5 Pro，18 核，64 GiB，Node 22.22.2、npm 10.9.7、Vite 8.4.4、React 19.3.1。rc.0 和 rc.1 取校验过 SHA-256 的本地归档 dist，rc.2 用打包前的相同 dist。三版各自使用锁文件离线安装，使用相同基准脚本和框架版本。每轮每组新建一个项目和子进程，依次首次构建、原样重建、只改第一个组件的标题。每页 4 KiB 重复正文，独立 TSX、共享布局与样式。合成内容的压缩率不代表真实站点。

表中每个单元格均为五轮中位数，三项依次为**首次 / 无改动 / 改一页**。总耗时覆盖 Vite build。进程树 RSS 每 100 ms 采样，含构建边界及随后逐页读回校验，不是精确瞬时峰值。暖构建包含清理旧目录。渲染计时含调度、缓存、可能延后的模块落盘和线程销毁。

| 配置 | 整站耗时（秒） | 渲染阶段（秒） | 进程树峰值（MiB） |
| --- | ---: | ---: | ---: |
| [rc.0](./results/rc2-paired-rc0-react.ndjson) | 11.66 / 9.62 / 8.60 | 6.60 / 3.49 / 3.58 | 1,487 / 2,302 / 2,809 |
| [rc.1](./results/rc2-paired-rc1-react.ndjson) | 8.41 / 9.76 / 9.84 | 4.79 / 4.71 / 4.75 | 1,102 / 1,679 / 1,902 |
| [rc.2 默认](./results/rc2-paired-rc2-react.ndjson) | 8.165 / 10.61 / 10.45 | 3.17 / 3.34 / 3.37 | 1,172 / 1,372 / 1,754 |
| [rc.2 页面缓存](./results/rc2-paired-rc2-incremental.ndjson) | 8.00 / 4.65 / 4.71 | 3.89 / 0.13 / 0.16 | 1,232 / 1,495 / 1,639 |

### 配对结果与复测

按原有 `tests/compare.mjs` 口径，先分别取两组中位数再相除。默认首次比 rc.0、rc.1 分别快 30.0%、2.9%。暖构建分别慢 10.3%、8.6%，改一页分别慢 21.5%、6.3%。默认峰值相对 rc.0 分别降低 21.2%、40.4%、37.6%，相对 rc.1 首次上升 6.4%，随后降低 18.3%、7.8%。内存紧张时可显式指定串行批量。

五轮耗时波动很大。例如 rc.0 首次为 6.04–13.28 秒。为保留相近时间运行的对应关系，另按每轮 `(新耗时 / 同轮基线耗时 − 1) × 100%` 计算，再取五个比值的中位数。A、B、C、D 对应上表四行，运行顺序为 ABCD、BDAC、CADB、DCBA、ACBD。两种统计量都保留，仅凭五轮样本无法排除机器负载的影响。

| 同轮耗时变化中位数 | 首次 | 无改动 | 改一页 |
| --- | ---: | ---: | ---: |
| 默认相对 rc.0 | −28.6% | −21.1% | −24.7% |
| 默认相对 rc.1 | −27.7% | −20.7% | −30.1% |
| 页面缓存相对 rc.0 | −22.5% | −48.3% | −50.1% |
| 页面缓存相对 rc.1 | −21.5% | −49.0% | −52.1% |
| 页面缓存相对 rc.2 默认 | +8.1% | −35.7% | −36.8% |

默认改一页相对 rc.0 的分组中位数超过 15% 复测线。追加 [A → C → B、B → C → A 两轮复测](./results/rc2-repeat.ndjson)，保留上面的五轮原值。两轮中 rc.2 的三项耗时均低于两个对照版。两轮算术平均值如下。

| 默认模式 | 首次（秒） | 无改动（秒） | 改一页（秒） |
| --- | ---: | ---: | ---: |
| rc.0 | 6.09 | 7.44 | 7.75 |
| rc.1 | 6.64 | 7.94 | 7.90 |
| rc.2 | 4.51 | 5.85 | 5.86 |

复测中，rc.2 改一页相对两个旧版分别缩短 24.4%、25.8%。配对和复测结果支持默认优化有效。首次写页面缓存的同轮耗时中位增幅为 8.1%，建议在会重复构建且可保留缓存的环境启用。

## 优化原理与边界

- [工作线程](../src/core/batch.ts) 接收本批任务和图连接标志，按本次临时目录限定 URL。避免为每批复制整站模块列表和重建 URL 集合。文档组装仍在主线程，工作线程不再加载 parse5。每批销毁独立 ESM 注册表，保留页面间状态隔离。
- [构建调度](../src/core/build.ts) 对静态图直接取依赖。存在本地动态导入或多个样式来源时保留运行时追踪。自动分批按未命中页数触发，至少 4 个可用 CPU 且没有数据模块时最多同时两批。等待同组任务结束再清理，按原始页序输出。`renderBatchSize: 1000` 指定串行批次，`false` 保持主线程。二者均不限制编译器及最终 HTML 的内存。
- [线程专项记录](./results/rc2-worker.ndjson) 使用一万个入口名称、一个共享模块和一个实际任务，交替启动两个版本的真实线程各十次，记录创建到首个页面模块执行的时长。React 中位数 46.05 → 22.20 ms，Vue 67.10 → 44.45 ms。无工作线程的 rc.0 不参与。该专项包含模块钩子和首个模块加载。万页样本的 `workerStats` 只记录到适配器就绪，多个线程可重叠，不能相加当作墙钟耗时。
- [页面缓存](../src/integrations/cache.ts) 通过 `pages({ renderCache: 'content-v1' })` 显式启用。使用生成后的入口和静态、动态依赖代码、路径、base、框架、锁文件、模式、Node、水合状态和可复制 props 识别输入。缓存原始标记和实际使用的模块名，复用时重新解析当前资源。无法保真复制的 props 绕过缓存。无数据模块时仅写入未命中页可达的 SSR 模块。数据加载、Vite 编译、文档组装、清单、报告与最终文件输出仍执行。
- 静态分析无法知道未编入模块图的环境变量、文件、网络结果或外部依赖是否变化。请把这些输入的修订号纳入版本键。时间、随机值、全局状态或渲染副作用会影响结果时，保持关闭。每个快照最多 32 MiB，单条记录最多 1 MiB，仅在可信的私有缓存目录复用，损坏或不可写时可重新计算。入口编号变化、共享块变更可能扩大失效范围。

## 万页补充场景

每项独立运行一轮，作为正确性和资源观察，不推断版本间提速。Vue 3.5.48，内置 MDX 使用 `@mdx-js/rollup` 3.1.0。各行仍按首次 / 无改动 / 改一页排列。动态模板用原有两阶段验证。

| 场景 | 整站耗时（秒） | 进程树峰值（MiB） |
| --- | ---: | ---: |
| [React MDX 双缓存](./results/rc2-react-mdx-incremental.ndjson) | 7.36 / 4.31 / 4.31 | 1,422 / 1,788 / 2,124 |
| [Vue MDX 双缓存](./results/rc2-vue-mdx-incremental.ndjson) | 7.02 / 4.35 / 4.15 | 1,422 / 1,834 / 1,878 |
| [Vue 独立组件与页面缓存](./results/rc2-vue-individual-incremental.ndjson) | 7.19 / 5.57 / 5.56 | 2,017 / 3,150 / 3,174 |
| [React 动态模板](./results/rc2-react-dynamic.ndjson) | 2.70 / 3.88 | 485 / 735 |
| [Vue 动态模板](./results/rc2-vue-dynamic.ndjson) | 2.80 / 3.89 | 492 / 695 |

所有启用页面缓存的场景依次命中 0、10,000、9,999 页，后两次未启动线程。MDX 编译缓存命中数相同。Vue 独立组件连续构建峰值超过 3 GiB，受限 CI 需要另测自己的输入。主对照 60 次、额外复测 18 次、补充场景 13 次，合计 91 次万页构建，其中 rc.2 占 49 次。逐页断言路径映射、标题、正文、HTML 数量、无应用脚本、构建次数等，合计核对 910,000 份 HTML。主对照按阶段检查产物总字节数一致。

## 复现

```sh
npm ci
npm run bench -- 10000 5 react individual-edit
npm run bench -- 10000 5 react individual-incremental
npm run bench -- 10000 1 react mdx-incremental
npm run bench -- 10000 1 vue mdx-incremental
npm run bench -- 10000 1 vue individual-incremental
npm run bench -- 10000 1 react dynamic
npm run bench -- 10000 1 vue dynamic
node tests/compare.mjs --paired docs/results/rc2-paired-rc2-react.ndjson docs/results/rc2-paired-rc0-react.ndjson
node tests/compare.mjs --paired docs/results/rc2-paired-rc2-incremental.ndjson docs/results/rc2-paired-rc1-react.ndjson
npm run release:check
```

`bench` 写入带时间戳的 JSONL，需系统提供 ps。交错对照时，在对应版本的隔离目录安装锁定依赖并解出该版 dist，复制当前 `tests/bench.mjs`、`fixture.mjs` 和 `scale-cases.mjs`。按上述轮序分别调用 `node tests/bench.mjs 10000 1 react individual-edit`，D 组改用 `individual-incremental`。归档按版本合并并编号，`invocations` 保留各轮起始时间和参数。启动专项用 `node tests/worker-startup.mjs /path/to/rc1-project`，参数指向已安装依赖且含 dist 的对照目录。

## 发布候选验收

- 本地 `releases/1.1.0-rc.2/sidepages-1.1.0-rc.2.tgz` 含 56 个文件，压缩 49,735 B，解包 134,093 B。rc.0 为 44,892 B，rc.1 为 48,602 B。较 rc.1 增加 1,133 B，距 50 KiB 上限还有 1,465 B。保留类型、双语文档、三个公开入口，生产依赖仅 parse5。全新安装重建、压缩包消费端和留档包逐字节一致。SHA-256 为 `fd0c8fbd5c19ed4dcd7916d7fd6fe838b144dcf23e70b5687334069eda113a42`。
- macOS 上通过 `npm run release:check`、千页、Nginx 和版本矩阵。六个示例及其浏览器测试、类型、格式、Apache、首屏和预算均通过。React、Vue 核心分别 80/80、52/52，浏览器 13/13、12/12，隔离安装 63/63、64/64。Node 22.12.0、22.22.2 分别搭配 React 19.1.2、Vue 3.5.27，四组各 37/37。覆盖跨进程重建、失效、加载器、懒加载依赖、样式、水合和失败恢复。
- Linux ARM64 虚拟机在 Node 22.12.0 下编译源码，运行无浏览器核心测试和六个示例构建。React 78/78、Vue 50/50，各框架排除需要 Chromium 的两个 MDX 混合用例。macOS 与 Linux 都检查 Windows 盘符、跨卷、UNC 和特殊字符文件 URL，未在 Windows 实机验证。
- 官网副本对照 1.0.1 校验 46 个页面和 404 的元数据、清单及包完整性，不安装可选 MDX 编译器。Chromium 与 WebKit 的静态文档、双语切换、交互和路由均通过。
- jayzou.me 隔离副本应用已有迁移补丁并单独开启 `renderCache: 'site-test-v1'`，保留 external、Shiki 和数学公式处理。依次通过 `npm ci`、`npm run check:quick`（94/94）、`npm run check`（464/464）。跨进程重建从 0/35 到 35/35 命中。35 页脚本前正文与 1.0.1 逐字节一致，元数据、64 个历史跳转及 200 次 GET/HEAD 检查通过。临时修改 array.mdx，命中 34/35，仅目标文章正文变化。还原文件后命中 34/35，全部正文恢复。图片模型使用测试替身。Vite 仍提示部分客户端块超过 500 kB，站点原有预算通过，未提高阈值。
- 未修改本站正式工作区或官网依赖。未运行远程 CI、真实生产流量、原生 Windows 或线上部署，未发布 npm。留档目录内的迁移补丁沿用原版，使用者按确定性条件另行启用缓存。
