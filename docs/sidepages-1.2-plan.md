# SidePages 1.2 建议 · 让已有 SPA 能验证接入影响

本文记录 1.1.1（`bfedb82`）的调研结果与版本建议。附[复现脚本](../tests/spa-audit.mjs)与[两套框架的原始记录](results/spa-audit-1.1.1.ndjson)。[1.1.2](validation-1.1.2.zh-CN.md) 已修复首批 SPA 接入兼容性问题。[1.1.3](validation-1.1.3.zh-CN.md) 进一步修复了 Vite 启动期间漏掉文件新增事件后持续返回 404 或误入 SPA 的问题。

**当前决策**　`1.2.0-rc.0` 进入本地候选验收。范围、后续投入和发布条件以[项目复盘](sidepages-1.2-review.zh-CN.md)和[候选验收记录](validation-1.2-rc.zh-CN.md)为准。见[检查器指南](check-routes.zh-CN.md)、[示例清单](../examples/route-check.json)、[首轮验收](validation-1.2-dev.zh-CN.md)和[第二轮验收](validation-1.2-dev.1.zh-CN.md)。以下保留当时的调研和规划，未列入候选范围的建议暂不排期。

## 决策摘要

**建议先出 1.1.2 兼容性补丁，再用 1.2 交付一项核心能力。开发者给出必须保留的业务 URL，就能在合并前看到哪些地址将被接管，并在部署后验证实际收到的页面。**

最适合 SidePages 的团队已有一套依赖登录、浏览器 SDK、懒加载和业务路由的 Vite 应用，只想加帮助中心、定价页、更新日志或少量交互工具。保留原入口很有价值。接入后最隐蔽的故障发生在入口之外。我们在两个框架里都看到了同一现象，应用内进入设置页完全正常，刷新却得到另一份有效 HTML。只检查构建退出码、请求状态或 JS 体积都会漏掉它。

**接入建议。** 能控制托管规则的项目可以先给新页面分配独立 URL，保留原首页，沿用默认关闭水合的配置。根 Hash 路由要加静态首页、全站导航由 Service Worker 接管、关闭 CSS 拆分又要水合、存在同名业务路由时，应先解决下文的冲突。对主要需求是预渲染既有业务路由的用户，直接说明 SidePages 需要独立静态入口。

## 1. 现有能力与价值

| 现有能力 | 已经解决的问题 | 仍由接入方负责 |
| --- | --- | --- |
| React / Vue 的 Vite 插件，默认 hybrid，可独立 static | 一次 `vite build` 输出 SPA 和独立 HTML。静态渲染不需要执行 SPA 启动文件 | 新页面及其共享依赖要能在 Node 执行。登录 SDK、单例 store、顶层 `window` 仍可能经共享组件被导入 |
| 目录扫描、`entries()`、`wrap`、`resolvePage`、MDX、构建数据和动态路径 | 复用组件与内容目录，可将一份模板构建为许多 URL | 显式条目要提供具体 URL。构建期内容需要自己更新，缓存键要覆盖图外输入 |
| 默认静态页 0 B 应用 JS，按 URL 整页水合 | 帮助页无需加载应用即可阅读，计算器可单独恢复交互 | 不继承 SPA 的鉴权、Provider、状态或 `index.html` 注入。所有水合 props 均公开。跨文档导航无法承诺保留内存草稿 |
| `sidepages.json`、Apache 规则、Fetch 处理器、Nginx 示例 | 已知页面、范围、回退文件有统一描述，已检查静态页之间及其与公共文件的冲突 | 未读取业务 Router。真实宿主、CDN 和 Service Worker 各有自己的优先级，线上不会自动采用清单 |
| 分批渲染、可选渲染缓存、资源报告 | 有处理大内容站与定位资源的基础 | 缓存命中只省去部分渲染，编译、数据加载和写出仍有成本 |

一次命令里有客户端构建和独立 SSR 编译。后者复用 Vite 配置，带上传、生成文件等副作用的第三方插件要核对执行环境。[构建实现](../src/core/build.ts#L113) · [G06 规模测试](../tests/scale.test.mjs) · [1.1 构建基准](benchmark-1.1-final.zh-CN.md)

本轮登录样例加静态博客后，原 SPA 首屏脚本 gzip 增量在 React、Vue 都为 **0 B**。加水合计算器的另一套样例增量分别为 **709 B、143 B**。这是测试项目的数据，无法证明任意分块或 CSS 配置均隔离。当前 Node ≥22.12、Vite ^8.4.4、React 19 或 Vue ^3.5 的门槛也会限制存量项目采用。此前 React 18 缺少 `react-dom/static`，部分旧版本试验没有通过。建议先把安装门槛放到接入检查首项。[版本试验](validation-1.1-dev.zh-CN.md) · [当前依赖](../package.json) · [资源对照](../tests/budget.mjs)

## 2. 实测发现

以下现象在 React 和 Vue 两套最小应用均复现。表中 dev 是 Vite 开发服务，preview 是构建后的 Vite 本地预览。线上效果还取决于宿主规则。

### 2.1 应优先修复的实现问题

| 优先级 | 触发条件及实测后果 | 原因与建议 |
| --- | --- | --- |
| P0 · 开发启动失败 | 原 SPA 导入 `document.graphql?raw`，原生 Vite 开发返回 JS 200，默认接入后该模块 500，入口没有执行。两边 preview 都正常。在没有静态页的额外对照中也能触发 | [dev 分派](../src/core/server.ts#L182)在 Vite 转换前接管请求，未知扩展名和 `Accept: */*` 可被重写到 `index.html`。在扫描和加载前放行明确的脚本、样式、Worker、Vite 模块请求。保留原 URL 和查询参数 |
| P0 · 同一原因影响原生 MDX | `mdx: true` 加水合，子目录 `/site/calc/` 有正文，开发时 `calc.mdx` 模块 500，按钮仍为 0。preview 点击变 1 | 仅补扩展名表会继续漏掉其他插件。用浏览器的请求目标和 Vite 查询标记共同判断，补无请求目标头、真实文档带同名查询参数的对照。[原有 MDX 交互测试](../tests/mdx.test.mjs#L154)只打开 preview |
| P0 · 生产样式串入 | `hydrate: true`、`build.cssCodeSplit: false`，FAQ 页导入全局 `button { display: none }`。SPA 登录按钮仍在 DOM，实际不可见。其余三种开关组合都可见 | [水合入口](../src/core/plugin.ts#L183)与 SPA 进入同一客户端构建，[Vite 关闭拆分时合并全部 CSS](https://vite.dev/config/build-options#build-csscodesplit)。补丁先对有水合入口的混合构建明确告警。恢复拆分或限定页面选择器。严格检查可拒绝该组合，不要静默覆盖用户配置 |
| P1 · 开发丢状态 | 停在 `/dashboard`，只改帮助页标题，整个 SPA 文档重载，测试用的内存草稿消失 | [监听器](../src/core/server.ts#L106)广播 `full-reload '*'`。分开处理路由表失效与浏览器刷新。让静态文档订阅开发事件，SPA 保留 Vite 原生 HMR。覆盖共享依赖、动态页、首页和子目录 |
| P1 · 开发误报成功 | 仅设 `spa.scope: '/app/'`，无静态首页和自定义 404。dev 的 `/`、`/index.html` 都返回 SPA 200，preview 都是 404。`/app/login` 两端正常 | [未命中分支](../src/core/server.ts#L47)交回 Vite 后，MPA 仍能找到源目录 `index.html`。阻止已判定不属于 SPA 的文档再次匹配源入口，同时放行真实资源 |
| P1 · 保留目录不一致 | 生成 `/assets/help/` 可构建，dev 返回 404，preview 返回 200。无尾斜杠时分别为 404 和 308 | [页面校验](../src/core/pages.ts#L146)和[请求判定](../src/core/routes.ts#L211)使用了不同边界。Nginx 示例也优先保护 `/assets/`。先统一诊断和迁移提示，兼容策略明确后再收紧构建 |

**隔离实验。** 在临时副本里，对明确的脚本等请求提前放行，对缺少请求目标头的请求补查 Vite 查询标记。两个框架的 GraphQL 模块均从 500 变为 200，MDX 按钮均恢复交互。把一次刷新限定到该样例的 `/help/index.html` 后，两秒观察期内控制台均保留草稿。该实验只验证原因，定向路径是单页对照，尚未覆盖首页、共享依赖与多页更新。没有将这个临时实现写入产品。[Vite 中间件顺序](https://vite.dev/guide/api-plugin#configureserver) · [Vite 原始资源导入](https://vite.dev/guide/assets#importing-asset-as-string)

### 2.2 旧功能如何在没有报错时改变

这些情况涉及路由所有权、明确的保护规则或宿主配置。修复时要保留缺失资源 404、非法路径拒绝和静态内容公开的边界。

| 场景 | 实测结果 | 现在怎么接 |
| --- | --- | --- |
| 同名旧路由 | React Router Link 或 Vue RouterLink 进入 `/settings` 显示 Settings。加同名静态页后，点击仍正常，刷新转到 `/settings/` 显示 Public | 保留旧路径，静态内容换独立地址。跨文档用带 base 的普通链接，React Router 也可用 [reloadDocument](https://reactrouter.com/api/components/Link#reloaddocument)。不要预期客户端路由守卫会在独立 HTML 上执行 |
| 根 Hash 路由 | `/#/settings` 加帮助页后仍是 Settings，加静态首页后变成 Home | [片段不会发给服务器](https://router.vuejs.org/guide/essentials/history-mode.html#hash-mode)。保留根 SPA，或计划迁移到 `/app/#/settings`，同步旧链接。仅改服务端 fallback 无法分辨这两个首页请求 |
| 业务地址像资源 | 原生 Vite 对照中，`/@jay`、`/editor/app.js`、`/reports/file.pdf` 返回 SPA 200，接入后 dev 和 preview 都是 404。`/tags/100%25`、`/orders/a%2Fb` 则变成 400。`/users/jay.z` 正常 | [保留前缀、后缀和编码检查](../src/core/routes.ts#L49)会改变匹配。先对照实际 URL。缩小过宽的 `@` 匹配要保留 Vite 内部路径。文件标识可放查询参数，避免直接放开编码分隔符 |
| 静态目录圈得过大 | 默认下 `/help/desk` 仍进 SPA。开启 `staticScopes: ['/help/']` 后变为 404，即使只生成一篇帮助页 | 首次只增加具体页面。确认整个前缀没有工单、回调、下载等业务后再设置范围。检查页面删除后是否从 404 意外变成 SPA 200 |
| 旧 Service Worker | 普通链接到 `/help/?src=app#faq`，前进和后退正常。模拟所有导航都取 `/index.html` 的 Worker 后，地址不变、状态 200，内容是 Dashboard | 限定导航回退范围，排除静态页、静态范围及规范跳转。优先使用明确的 SPA 前缀。分开验证无缓存新访客与旧 Worker 控制下的回访者。[Workbox 导航规则](https://developer.chrome.com/docs/workbox/modules/workbox-build) |
| 动态模板覆盖面过广 | 根 `[slug]` 的 `getStaticPaths()` 抛错，开发时 `/dashboard`、`/login`、固定 `/help/` 都是 500，`/users/next` 仍为 200 | [候选模板按路径形状选取](../src/core/server.ts#L193)。优先放在 `/blog/[slug]` 下。报错应给出请求与候选模板，不能静默回退到 SPA 掩盖漏页。构建失败时保留上一份可部署产物 |
| 原应用全目录导入 | `import.meta.glob('./src/**/*.ts')` 收进 `.data.ts`，构建按设计拒绝。加 `!./src/static-pages/**` 后成功 | 排除静态目录，或把它移出业务扫描范围。检查组件自动注册和文件路由插件。[Vite 排除语法](https://vite.dev/guide/features#negative-patterns) |

其中 HTTP 对照只说明是否返回原 SPA 外壳，具体应用是否定义了这些路径要靠真实项目确认。Worker 是可复现的全导航回退样例，未测具体 PWA 插件版本。跨文档的查询串和片段已验证，未验证异步布局变化后的像素级滚动恢复。[历史迁移记录](validation-1.1-final.zh-CN.md)里旧版和新版都曾出现定位漂移。

### 2.3 上线前最容易漏的一步

原来把所有缺失 URL 重写到 `index.html` 的主机，加静态首页后可能让登录回调和深链接全都显示首页。在默认根 SPA 下，静态首页占用 `index.html` 后，SPA 已移动到 `__spa.html`。限定到 `/app/` 时对应 `app/index.html`。核对 [回退规划](../src/core/routes.ts#L167) 与 [实际移动入口的位置](../src/core/plugin.ts#L250)。

还要检查托管平台自己的规则。例如 [Cloudflare Pages](https://developers.cloudflare.com/pages/configuration/serving-pages/#single-page-application-spa-rendering) 默认行为下，新增顶层 `404.html` 会关掉原先的 SPA 自动回退。即使本地 preview 全绿，原来的深链接也可能变成 404。此处依据平台文档，未在远程环境部署。

仓库官网提供了一个可复用的布局。[官网配置](../website/vite.config.ts)使用 `base: '/sidepages/'`，将 SPA 单独放在 `/demo/app/`，再由 [HashRouter](../website/src/app/main.tsx) 管理片段。本地已有产物含 46 个普通静态路径，静态首页、404 和 `demo/app/index.html` 各自独立。已有根路径业务不宜仅为接入插件而整体迁移到该布局。

## 3. 社区方案与选择依据

按用户要完成的任务比较。资料来自项目文档和公开问题，未重跑竞品基准，未用下载量或单个 issue 推断需求规模。

| 方案 | 适合的任务 | 对 SidePages 的启发 |
| --- | --- | --- |
| [React Router Framework Mode](https://reactrouter.com/how-to/pre-rendering) | 已用框架模式，想预渲染部分现有路由、复用 loader，同时保留 SPA 回退。预渲染根路径时生成独立的 `__spa-fallback.html` | 混合回退已有成熟方案。强调已有 BrowserRouter 应用可保留浏览器入口，新增页面可以独立、默认无应用 JS |
| [vite-ssg](https://github.com/antfu-collective/vite-ssg) 与 [vite-react-ssg](https://github.com/Daydreamer-riri/vite-react-ssg) | 围绕 Vue 或 React 应用入口与路由生成静态页面，适合重用整套应用视图 | 用真实登录 SDK、路由守卫、懒加载作为样例，量化保留原入口能少改什么。已有用户报告 [OIDC 依赖在构建中读取 window](https://github.com/antfu-collective/vite-ssg/issues/234) |
| [vite-plugin-virtual-mpa](https://github.com/emosheeep/vite-plugin-virtual-mpa) 和 [Vite 自建 SSG](https://vite.dev/guide/ssr#pre-rendering-ssg) | 多个 HTML 入口、模板和重写，或已有团队自行组织构建 | 这是低改造成本场景的直接替代。SidePages 要让开发者少维护组件渲染、动态 URL、静态正文、资源隔离和托管回退之间的对应关系 |
| [Vike](https://vike.dev/render-modes) | 按页面选择 SPA、SSR、SSG 和 HTML-only，需要更完整的渲染体系 | 渲染模式的数量不足以形成优势。保留 Vite 默认入口和 Router，减少项目迁移步骤更有说服力 |
| [Astro Islands](https://docs.astro.build/en/concepts/islands/) | 以内容为主，页面内只有少数组件要加载 JS，还要按可见性延迟加载 | SidePages 目前按整页水合。页面里只有一个小控件却需下载整页代码的场景值得量化，等真实样本证明收益再排期 |

有两类社区反馈与本次实验相符。[React Router #12905](https://github.com/remix-run/react-router/issues/12905) 描述了本地正常、部署后动态页出现静态首页内容。[virtual-mpa #35](https://github.com/emosheeep/vite-plugin-virtual-mpa/issues/35) 描述了重写范围过宽，另一个目录的页面被错误接管。这些是历史个案。对 SidePages 最值得验证的机会是让用户在发版前看见**哪一条旧链接会发生什么变化、原因在哪、怎样验证修复**。

## 4. 下一个版本怎么排

以下是建议顺序，接口名和发布号均待实现验证。

### 1.1.2 · 先降低现有接入风险

1. **修开发请求分派。** 模块和资源先于模板扫描。把 GraphQL 原始导入、MDX 水合、无静态页、`?url`、无请求目标头、带查询的文档和子目录放进双框架回归。原 SPA 能挂载且 MDX 按钮能点击才算通过。
2. **对生产 CSS 风险给出可操作诊断。** 指明配置和受影响页面。保留 Vite 用户设置，覆盖四个开关组合、局部 CSS、共享样式和异步组件。断言登录按钮可见可点、计算器有样式且可交互。告警只是临时防护，关闭拆分时不能承诺样式隔离。
3. **修开发与预览分歧，缩小重载范围。** 优先处理受限 SPA 的源首页误返回和静态页修改导致的整站重载。对保留目录先告警。首页刷新需特别测试，Vite 客户端会把 `/index.html` 当作全局重载。
4. **把核心测试放到 PR。** 当前仓库工作流主要验证官网。建议在 `src/`、`tests/`、锁文件或框架样例变化时运行双框架核心、浏览器和部署回归。将专项脚本中可确定的预期写成断言，保留诊断脚本用于观察差异。已有 [R01–R12](../tests/matrix.mjs) 和资源预算继续作为基线。

### 1.2 · 主功能为业务 URL 检查与部署验证

**第一步，构建前后给出可读差异。** 输入项目愿意维护的少量具体 URL、允许新增的静态前缀、上次构建清单（可选）。首接入没有旧清单时，以项目声明的期望为准，可额外提供原站响应样本。优先覆盖登录、回调、邀请、付款返回、深层设置、旧书签和已知 404。使用合成参数，避免真实凭证、会话和用户数据。动态路由由项目提供代表性实例，插件不执行任意业务路由模块。

| 用户声明 | 当前结果示例 | 诊断 |
| --- | --- | --- |
| `/settings` 应进入 SPA | 308 → `/settings/` → 静态 HTML | 同名静态页覆盖，给出源文件和最终 URL |
| `/help/desk` 应进入 SPA | 404 | 命中 `staticScopes`，指出可收窄的范围 |
| `/login` 应进入 SPA | 清单期望 `__spa.html`，测试站返回静态首页 200 | 先检查回退重写和 Worker，列出实际 HTML 的入口差异 |
| `/help/old/` 已下线 | 返回 SPA 200 | 旧页面删除后被默认回退接管，请明确选择重定向或 404 |

复用 [路由判定](../src/core/routes.ts#L230)、[清单](../src/core/routes.ts#L39) 和 [页面来源](../src/core/build.ts#L502)。匹配时区分规则预测、真实文件优先级和实际响应。报告只在本地或 CI 留存，不把业务路由、源文件名或测试数据写入公开清单。先用仓库脚本试用，稳定后再决定是否从 `sidepages/deploy` 导出无副作用的判定函数。默认提示变化，项目明确保护的路径发生冲突时由 CI 阻断。避免把所有潜在的通配符重叠都当成错误。

**第二步，用同一份路径表验证真实部署。** 从 [replay.mjs](../tests/replay.mjs) 提炼可复用检查，显式指定预览或测试站地址才发请求。记录 GET/HEAD、状态、Location、MIME、入口脚本、静态正文标识、404 和缺失资源。识别“200 但页面错了”。再用可选浏览器样例核对应用内点击、刷新、返回、懒加载、Hash、旧 Worker 和实际交互。纯 HTTP 检查无法覆盖这些行为。首版给出 Nginx 与 Workbox 配置建议，沿用 Apache / Fetch 适配器，避免自动改写用户配置。

**第三步，按试用反馈取舍。** 在一个 React 和一个 Vue 存量应用各跑一次接入，至少一方有 PWA 或业务回调。比较接入前后修改的文件、原业务流程结果、首屏脚本和 CSS、检查发现的真实冲突与误报。若主要阻力是安装版本，优先花下一轮资源补兼容矩阵。若主要阻力是“帮助页只有一个交互组件却要水合整页”，再以下载体积和交互延迟决定是否试验组件级水合。

### 后续候选

- **按依赖来源解释资源变化。** 在已有 `onPagesResolved` 基础上对比 SPA 首屏和懒加载路由，指出哪个水合入口引入了全局 CSS 或新脚本。先从 CSS 合并与明确的客户端导入做起，避免把合法共享依赖全报成污染。
- **跨文档链接检查。** 用构建清单检查静态 HTML 中的站内链接、base、锚点和失效跳转，区分已声明 SPA、静态页面和未知目标。链接到 SPA 由项目样本确认，避免把所有 SPA 200 都算有效。可先提供测试配方，保留普通链接。
- **暂缓**自动预渲染现有 Router、运行时 SSR、客户端导航接管、通用主题和大规模缓存重写。前几项会引入新的运行时或路由耦合，后两项与本次实测的接入障碍关系较弱。

## 5. 业务方今天可执行的接入清单

1. **建基线。** 在未接入的构建中保留关键 URL、最终标题或 DOM 标识、应用脚本、登录与回调结果。检查 Vite 版本、绝对路径 base、默认单入口、根 Hash、代理、文件路由和广域 glob。自定义入口、库模式、监听构建已有显式限制。
2. **只加一个独立页面。** 先用 `pages()` 和一个无水合的 `/help/`，保留原首页。跨边界使用 `<a>` 和正确的 base。只有整个前缀确定归静态站后才设置 `staticScopes`。共享组件不要从应用启动模块转导。
3. **验证老业务。** 同一地址分别用 Router 点击、新标签直达、刷新、前进后退。核对登录表单、支付回调模拟参数、懒加载、API 的 JSON 响应、下载 MIME 和未保存草稿。将必要状态持久化或在离开前提醒。
4. **验证发布。** 在测试域名用无 Worker 和旧 Worker 两种状态核对结果。用构建清单核对入口，检查无尾斜杠跳转保留查询、静态正文禁 JS 可读、未知静态 URL 与缺失资源返回 404。上一版 HTML 引用的哈希资源在缓存过渡期仍要可用。
5. **回滚。** 发现错页、业务回调失效或生产样式串入，恢复同一版本的 HTML、资源、重写规则和 Worker 更新策略。单独回退 npm 包无法修复已经缓存的导航响应。

## 6. 复验与证据边界

本次 macOS arm64，Node 22.22.2，Vite 8.4.4，React 19.3.1 / React Router DOM 7.18.8，Vue 3.5.48 / Vue Router 4.6.5，Chromium 159.0.8154.6。既有测试按运行阶段计数，有场景重叠。

| 命令 | React | Vue |
| --- | ---: | ---: |
| `npm test` | 82/82 | 56/56 |
| `npm run test:browser` | 13/13 | 12/12 |
| `npm run test:deploy`（Apache） | 6/6 | 6/6 |

追加的独立脚本从项目根目录运行，依赖仓库已安装的开发依赖、匹配的 Chromium 和本机回环端口。脚本用临时项目输出每个框架一行 JSON，退出成功只表示完成采集，已观察到的故障仍保留在输出里。两组除框架标记外的数据一致。原始数据见 [spa-audit-1.1.1.ndjson](results/spa-audit-1.1.1.ndjson)。

早期复跑时，Vue 有一次在写入草稿前发生导航，采集被中断。将写入时点移到应用挂载且初始网络请求稳定后，连续三轮两框架输出均与归档逐字一致。隔离实验也再次复现了模块加载、MDX 交互和草稿保留三项变化。

```sh
npm run build
node tests/spa-audit.mjs
SIDEPAGES_FRAMEWORK=vue node tests/spa-audit.mjs
```

未在真实客户应用、生产账号、远程 CDN、具体 PWA 插件、Safari 或 Firefox 上复验，未重跑 Nginx。与登录有关的测试使用合成 UI 和浏览器存储。资料调研与合成对照能确认触发条件，无法估计实际受影响用户比例或需求规模。
