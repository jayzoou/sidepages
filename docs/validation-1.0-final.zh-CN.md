# SidePages 1.0.0 最终候选验收

**状态**　本次通过 [G01–G08](sidepages-design.zh-CN.md#acceptance) 和 [R01–R12](sidepages-design.zh-CN.md#routing) 验收。新包位于 `releases/1.0.0/sidepages-1.0.0.tgz`。根目录同名包为[上轮候选](validation-1.0.zh-CN.md)，请按目录和哈希区分。未发布 npm，未推送 GitHub。

## 本轮变化

- 默认使用[英文 README](../README.md)，可切换[简体中文](https://github.com/jayzoou/sidepages/blob/v1.0.0/README.zh-CN.md)。首屏说明已有 SPA、静态页面和可交互页面的区别。两个框架均用一个 Vite 配置和一个组件接入。完整博客、数据、按页水合与部署另见[指南](zh-CN/guide.md)、[API](zh-CN/api.md)、[部署](zh-CN/deployment.md)和[迁移](zh-CN/migration.md)。
- 开发时按请求匹配候选模板，复用同组的加载过程，出错后允许重试。单个数据源故障不会拖垮无关 SPA 路由、代理、Vite 客户端和其他命名空间。能匹配同一路径形状的动态模板仍需加载。生产构建继续完整校验并拒绝失败的加载器。
- 保留三个 ESM 子路径与 v1 清单。新增仅返回元数据的 HeadOnly 类型，保留 PageData 与 StaticPath 的 props 约束。补齐英文类型注释及缺失依赖、浏览器专属代码和水合路径错误提示。
- 允许带点的用户名与版本号，用明确的资源后缀和资源目录隔离缺失资源。更具体的 HTML 媒体范围优先。新增 Nginx 根路径混合站模板，保留 Apache 与 Fetch 适配器。

## 包与环境

| 项目 | 结果 |
| --- | --- |
| 版本 | `sidepages@1.0.0`，作者 jayzoou，仓库地址按用户指定配置 |
| 压缩包 | 44 个文件，40,766 B（39.8 KiB），解压 123,706 B。低于 50 KiB 预算 |
| SHA-256 | `1c9f90e68f682562a59778d23b738f2960adf08ba5a7a06c175aeb2629e7e6f0` |
| 依赖 | 直接生产依赖 1 个 parse5，传递依赖 entities。无 optionalDependencies。Vite 必需，React、React DOM、Vue 为可选 peer |
| 主环境 | macOS arm64，Darwin 27.2.0，Apple M5 Pro，18 核，64 GiB。Node 22.22.2、npm 10.9.7、TypeScript 5.9.3、Vite 8.4.4、Chromium 159.0.8154.6 |
| 框架 | React 和 React DOM 19.3.1、React Router DOM 7.18.8、@vitejs/plugin-react 6.3.1。Vue 3.5.48、Vue Router 4.6.5、@vitejs/plugin-vue 6.1.2 |
| 最低 Node | [macOS arm64](results/final-min-mac.log) 的 Node 22.12.0 通过核心 76 项和浏览器 23 项。[本地 Linux arm64 虚拟机](results/final-linux.log) 的 Node 22.12.0 通过 TypeScript 编译、核心 76 项和三套示例构建。虚拟机仅启用回环网络 |

本地无 Git 元数据。用 [JSONL 首行](results/bench-1797628822904.jsonl)的源码和锁文件 SHA-256 核对测试输入。另在干净目录排除 node_modules、dist 和旧结果，[离线安装](results/final-ci.log)后执行 [release:check](results/final-release.log)。源目录重新 npm pack 的产物与干净环境已验收的包逐字节一致。

## 功能、文档与部署

各套件有重叠，不将重复运行相加为唯一用例数。

| 套件 | React | Vue | 检查内容 |
| --- | ---: | ---: | --- |
| npm test | 51/51 | 25/25 | 固定及动态页、数据、失败重试、代理、部署、千页、兼容性 |
| test:browser | 12/12 | 11/11 | 登录、路由、刷新、HMR、无 JS、共享 CSS、水合和脚本预算 |
| test:deploy | 6/6 | 6/6 | Apache 2.4.67、根路径及子目录部署、文件和回退 |
| test:paint | 1/1 | 1/1 | 静态文档与手写 HTML 限速对照 |
| 隔离安装 | 35/35 | 36/36 | 安装到单框架消费端、类型、构建、交互和网络回归 |
| [test:nginx](results/final-nginx.log) | 2/2 | 2/2 | Nginx 1.28.3 真实进程，A 和 B 两种根路径布局，共 92 条 GET/HEAD |

- 格式、类型、三套仓库示例的生产构建均通过。包内文件白名单、文档相对路径和锚点、作者及仓库元数据通过检查。分别在只安装一个框架的项目中检查另一框架的缺失依赖提示。默认安装不引入 Router、图片编码器或另一个框架。
- 从压缩包中提取并实际构建、预览英文和中文的 React、Vue 帮助页与静态博客，共六组。另做[三个独立示例和四个指南计算器组合](results/final-standalone.log)，核对计数、无警告及相邻页面零脚本。
- Apache [React](results/apache-react-1797629492046.jsonl) 和 [Vue](results/apache-vue-1797629494219.jsonl) 各回放 88 条。原有私有验收站使用合成文件与 Worker，站点提交 `15685377a886981f0af1fd44ad2a318dfadb63e1`。入口首次认证返回 401，给入口添加独立查询参数后通过，未调整访问权限。[React](results/sites-react-1797629190390.jsonl) 和 [Vue](results/sites-vue-1797629214200.jsonl) 各 88 条通过。覆盖 A/B/C/D/sub 的 GET 和 HEAD，包括 308、查询串、正文、Content-Type、资源、拒绝 HTML 及含点路径。另验 SPA 深链刷新和禁用 JS 阅读帮助页。凭据未写入产物或日志。常规测试不访问远端。

## 浏览器预算

下表取干净环境的隔离安装结果。脚本按实际下载文件逐个 gzip 后计算，内嵌 JSON 单列。

| 对照 | React | Vue | 预算 |
| --- | ---: | ---: | ---: |
| 默认静态文章应用脚本 | 0 B | 0 B | 0 B |
| 只加静态博客，SPA 相对原应用 | 0 B | 0 B | ≤ 1 KiB |
| 加入水合计算器，SPA 相对原应用 | +707 B | +144 B | ≤ 1 KiB |
| 计算器相对手写水合 | +438 B | +120 B | ≤ 1 KiB |
| 内嵌 JSON | 22 B | 22 B | 单列 |

Chromium 下行 4 Mbps、上行 1 Mbps、延迟 80 ms、CPU 降速四倍。每个框架每种文档冷启动五次，交错访问。4,419 B 的文章与手写 HTML 字节相同，每次仅请求文档和 CSS。FCP 和 LCP 的中位数在 React 中均为手写 204 ms、生成 200 ms，在 Vue 中均为手写 200 ms、生成 204 ms。最大回退 2%，低于 10% 预算。CLS 全部为 0。仅适用于该样例和机器。

## 构建预算

以[上轮完整候选](results/bench-1797626740174.jsonl)为基线。两套框架、动态模板和独立组件分别生成 10、100、1,000 和 10,000 页，冷暖各五次。首轮 160 次，另做 10 次复测。全部核对 HTML 数量、逐页标题、内容、映射、零 JS 文件和两次编译（一次客户端、一次 SSR）。[完整样本](benchmark-1.0-final.zh-CN.md)和[中位数变化](comparison-1.0-final.zh-CN.md)保留两轮数据。

| 首轮冷构建中位数 | React 动态 | React 独立 | Vue 动态 | Vue 独立 |
| --- | ---: | ---: | ---: | ---: |
| 1,000 页 | 1.21 s | 2.39 s | 1.61 s | 2.60 s |
| 10,000 页 | 12.46 s | 23.60 s | 11.07 s | 28.72 s |

32 组里 30 组首次即未超出 15% 复测线。Vue 千页动态模板初测冷暖耗时分别增加 35.6% 和 29.9%。首轮部分时间同时执行其他本机验收，不能据此确定差异来源。结束其他验收后使用同一源码、锁文件和机器[单独复测](results/bench-1797629798236.jsonl)，五次冷构建中位数 1,188.3 ms（+0.2%），五次暖构建 1,220.6 ms（−2.2%）。未观察到持续超过 15% 的耗时或内存回退。Vue 万页独立组件冷构建仍较上轮增加 11.5%，是后续重点观察项。

冷构建使用新进程和目录，暖构建复用进程和输入。未清除系统文件缓存。每页约 4 KiB，进程树 RSS 每 100 ms 采样，可能漏掉短峰值或重复统计共享内存。万页为压力观察，不作为其他项目的构建耗时承诺。

## 复现与范围

```sh
npm ci
npm run release:check
npm run test:nginx
npm run bench -- 10,100,1000,10000 5
npm run bench -- 1000 5 vue dynamic
```

完整检查需要匹配的 Chromium 和 Apache。Nginx 可通过环境变量 NGINX 指定。重复验收若存在内容不同的候选包会停止，防止覆盖。基准与远端验证独立执行。[回放说明](validation-0.5.zh-CN.md#重放命令)仅用于已授权的私有合成站点。

未覆盖 Windows、其他浏览器、所有依赖小版本、真实业务流量、对象存储或其他托管平台。Nginx 模板需按实际 base、范围和 API 代理配置调整。仓库链接按计划地址填写，未验证远端上线及 npm 账号权限。
