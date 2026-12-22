# SidePages 1.2.0 · 检查旧路由和部署结果

[示例清单](../examples/route-check.json) · [实现](../scripts/check.mjs) · [回归结果](validation-1.2-rc.zh-CN.md)

应用里点击“设置”一切正常，刷新后却出现另一个标题为 Public 的页面。两次都可能返回 HTTP 200。要识别这种问题，需要先明确哪些地址属于原 SPA，然后验证服务器实际交付的文件，最后确认浏览器挂载出了正确的视图。

## 下载独立检查器

需要 Node.js 22.12 或更高版本。npm 只发布插件。请从 [GitHub Release](https://github.com/jayzoou/sidepages/releases/tag/v1.2.0) 下载脚本与校验文件。在 macOS 或 Linux 上，可在业务项目根目录运行以下命令。请先确认 `tools/` 下没有同名文件，以免覆盖。

```sh
mkdir -p tools
(
  cd tools || exit 1
  base=https://github.com/jayzoou/sidepages/releases/download/v1.2.0
  curl -fLO "$base/sidepages-check.mjs" &&
  curl -fLO "$base/SHA256SUMS" &&
  shasum -a 256 -c SHA256SUMS &&
  node sidepages-check.mjs --version
)
```

## 从源码试用

在 SidePages 仓库根目录执行以下命令。

```sh
npm ci
npm run build:check
npm run build:examples
node local-pack/sidepages-check.mjs --dist examples/react-hybrid/dist --routes examples/route-check.json
node local-pack/sidepages-check.mjs --dist examples/vue-hybrid/dist --routes examples/route-check.json
```

将生成的 `local-pack/sidepages-check.mjs` 复制到业务仓库的 `tools/` 下即可使用。离线检查和 HTTP 检查不依赖业务仓库安装 Playwright。该脚本不在插件的 npm 安装包中。它不改 Vite 配置、不执行 Router 定义、不修改构建产物。已有的 v1 清单也能使用。

也可在本地打包 CLI。运行 `npm run build:check` 后在 SidePages 根目录执行下列命令。生成的私有测试包与单文件脚本来自同一次构建。请将实际生成的 tgz 交给测试项目，在项目中用 `npm install -D ./sidepages-check-1.2.0.tgz` 安装，随后可在 npm scripts 中调用 `sidepages-check`。离线及 HTTP 模式无需安装 Vite、框架或浏览器。

```sh
npm pack ./local-pack/cli --ignore-scripts
node local-pack/sidepages-check.mjs --version
```

### 1. 为原 SPA 建立受保护地址表

使用明确的 URL 样本。例如在项目根目录创建 `routes.json`，将设置页、登录回调、帮助中心、旧页面和静态资源分别列出。只使用测试参数。

```json
{
  "staticPrefixes": ["/help/"],
  "routes": [
    { "url": "/settings", "expect": "spa", "view": { "selector": "main h1", "text": "应用设置" } },
    { "url": "/callback?state=example", "expect": "spa" },
    { "url": "/help?from=app#billing", "expect": "static", "text": "帮助文档", "hydrate": false },
    { "url": "/help/retired/", "expect": "404" },
    { "url": "/assets/missing.js", "expect": "404" },
    { "url": "/health.txt", "expect": "asset", "mime": "text/plain" }
  ]
}
```

- `url` 使用以 `/` 开头、不含 Vite base 的站内地址。基路径只加一次。查询串用于验证跳转是否保留参数。片段只传给浏览器，因此 `/#/settings` 和 `/` 共用同一份 HTML。动态路由请提供具体地址，例如 `/team/42`。
- `expect` 指定所有权。可选 `spa`、`static`、`404`、`asset`。资源必须填写 `mime`，只写媒体类型。API、代理和保留路径单独验证。检查器不会将这些请求当作 SPA 成功。
- `text` 在构建和部署两端检查 HTML 正文片段，区分大小写并折叠空白。标题、脚本、样式、模板、`noscript` 和带 `hidden` 属性的内容不能代替正文。这个检查不计算 CSS，不执行 JavaScript。
- `hydrate` 仅适用于 `static`。设为 `true` 时要求有 SidePages 根节点、紧随其后的有效 JSON 数据和外部模块入口。`false` 禁止这组结构，其他脚本仍可存在。省略时不判断。同时声明 `hydrate: true` 和 `view` 后，浏览器还会验证直达和刷新时实际收到的入口脚本，要求在同源 base 范围内。脚本缺失、状态异常、MIME 或字节不符会失败。刷新时仅在初次验证通过且浏览器发起条件请求时接受 304。仍需单独测试复制、主题切换等实际操作。
- `view` 适用于依赖 JavaScript 的界面。每个选择器必须只对应一个元素，该元素须可见，文本须在折叠空白后完全相同。应选具体页面特有的标识。例如在两个视图共用同一个页面标题时，选择对应的二级标题。
- `staticPrefixes` 是允许增加静态页面的前缀，只减少新页面提示。它不会修改 `staticScopes` 或豁免已保护的地址。

**如何发现新页面漏生成**　从本次应上线的内容目录、发布记录或站点地图提取预期地址，按项目约定区分静态页和 SPA。构建端和路由端应复用同一份内容数据，验收还要核对本次新增的已知地址。若上一版和本次都漏了同一批地址，单看 `--previous` 没有警告。不要只从待测的 `sidepages.json` 反推预期。

例如，项目可以在自己的脚本中把已确认要发布的文章列表转成规则，再与原有 SPA 样本合并。下例的 `articles` 来自业务项目，`interactive` 是项目记录的水合要求。

```js
const routes = [
  { url: '/settings', expect: 'spa' },
  ...articles.map(({ path, interactive }) => ({ url: path, expect: 'static', hydrate: interactive })),
]
```

### 2. 构建后在 CI 中拦截冲突

```sh
npm run build
node tools/sidepages-check.mjs --routes routes.json --dist dist
```

默认不联网。读取 `dist/sidepages.json`，复用生产路由判定，检查规范跳转、静态作用域、真实文件优先级、回退文件与可选正文。空白 HTML、静态页与 SPA 回退文件的解析结果相同、相对或根路径引用的范围内 JS 入口或样式表缺失都会失败。没有选中的 URL 不做全量扫描。离线时没有部署域名，绝对网址请在 HTTP 阶段核对。首次接入不需要旧清单。可增加以下参数。

| 参数 | 用途 |
| --- | --- |
| `--previous artifacts/last/sidepages.json` | 看上次构建以来新增、删除的页面，以及 base、SPA 回退、静态范围的变化。删除后落入 SPA 的路径会标出当前归属 |
| `--sources artifacts/pages.json` | 用同一次构建的 `onPagesResolved` 结果补充静态页源文件。动态页面会对应到原模板 |
| `--json` | 将结构化报告写入标准输出，包含输入序号、判定、响应、脚本、浏览器结果和问题。可重定向到项目私有目录 |

要记录源码位置，可在 Vite 配置引入 `import { writeFile } from 'node:fs/promises'`，并在现有插件选项里加入 `onPagesResolved: rows => writeFile('pages.json', JSON.stringify(rows))`。把生成的文件保存在公开输出目录之外。若已有回调，请在原回调中追加记录操作。

| 退出码 | CI 处理 |
| --- | --- |
| 0 | 所有声明通过。未声明的变动可产生警告 |
| 1 | 存在受保护路径冲突、内容错误、网络异常或浏览器断言失败 |
| 2 | 参数、清单、输入文件或运行环境有误，请先修复检查配置 |

### 3. 使用同一份构建结果复验部署

```sh
npm install -D playwright-core
npx playwright-core install chromium
node tools/sidepages-check.mjs --routes routes.json --dist dist \
  --origin https://staging.example.org --browser --json > check-result.json
```

`--origin` 只传协议、主机和可选端口。若站点部署在 `https://staging.example.org/site/`，清单已提供 `/site/`。对只包含 HTTP 检查的表，省略 `--browser` 和浏览器安装步骤。有 `view` 的地址表在联网时必须显式开启 `--browser`。本地预测已冲突的行会失败并跳过请求。

- **HTTP** 分别发送 GET、HEAD。对清单预测的 308 校验同源 Location、路径和查询串，再独立请求预测的目标。不会跟随服务器返回的任意地址。校验状态、MIME 和解析后的 HTML 结构、文本、属性、脚本及水合数据。普通注释和属性顺序变化不会误判。对同源、base 内、由本地 HTML 引用的 JS 入口和样式表链接，再核对 GET、HEAD、MIME 与文件字节。同类资源按 URL 复用结果。不会递归遍历 CSS 的 @import、动态分块或跨域 CDN。每个 HTTP 请求超时 10 秒，单份响应体最多 8 MiB。
- **浏览器** 仅对声明了 `view` 且前序检查通过的地址启动视图检查。使用新上下文，分别直达和刷新，核对最终 URL、文档状态、可见元素和文字。报告标记响应是否由 Service Worker 提供。没有 `view` 的 SPA 请求最多证明外壳和入口正确。检查旧用户缓存时需在预先装好 Worker 的上下文重放，见[真实浏览器测试](../tests/check-browser.mjs)。
- **数据保护** 只在明确可信的测试站开启浏览器。浏览器会运行站点脚本和加载其依赖。报告隐藏地址中的查询和片段，不输出完整正文或响应头。路径、源码名、选择器配置以及服务端访问日志仍可能包含业务信息。请用合成数据，并将配置与报告留在私有仓库或 CI。

### 4. 等待业务数据并检查多个元素

```json
{
  "deployment": {
    "ignoreNonce": true,
    "ignoreMeta": ["edge-region"],
    "scriptComments": ["local edge marker"]
  },
  "routes": [
    {
      "url": "/projects",
      "expect": "spa",
      "view": {
        "ready": "main[data-loaded='true']",
        "stableMs": 300,
        "timeoutMs": 5000,
        "unobstructed": true,
        "assertions": [
          { "selector": "main h1", "text": "Projects" },
          { "selector": ".project-card h2", "text": "Alpha Lab" }
        ]
      }
    }
  ]
}
```

- 原有 `view.selector` 和 `view.text` 配置继续生效。也可以用非空的 `view.assertions` 数组，两种形式任选一种。建议至少覆盖标题和一个业务标识，避开持续变化的数字。各项在同一页面反复检查，必须在同一段时间内全都满足。报告中的序号从 1 开始。
- 默认跟踪导航开始后的同源 fetch 与 XHR，等请求结束，且所有断言连续稳定 300 ms。直达和刷新分别计时。导航超时 10 秒，加载完成后视图默认最多等待 5 秒。两个可配置时间取整数，`100 ≤ stableMs < timeoutMs ≤ 60000`。请求结束本身不代表业务成功。延后才开始的请求、跨域数据、长轮询和定时器页面请设置 `ready`。
- `ready` 是唯一可见的就绪选择器，设置后用它替代请求空闲判定。应在该页面的数据确实就绪后才出现。错误提示、骨架屏和初始空状态都不应满足它。就绪条件与正文同时复查。只匹配预期文字一瞬间不会通过。
- 仅对需要在当前视口内可见的元素启用 `unobstructed`。默认关闭。开启后检查元素和视口相交区域的中心和四个偏移点。至少一个点要命中元素本身或后代。不会自动滚动、点击或关闭弹窗。屏外内容会报 `offscreen`，拦截指针的遮挡会报 `covered`。穿透点击的覆盖层仍可能漏检。
- 可显式添加 `--screenshots ./private-results` 保存失败时的浏览器视口截图。只对到达浏览器步骤的失败生效，HTTP 或本地失败不会访问不匹配的页面。每次运行创建独立子目录，JSON 和文本报告记录相对文件名。截图可能含用户数据，避免放进公开输出或提交到 Git。

### 5. 区分部署差异和错页

默认严格校验。`deployment` 的字段均可省略，仅在已经确认差异来源后填写。

| 允许项 | 限制 |
| --- | --- |
| `allowDirectory301` | 设为 `true` 时，只有补目录末尾斜杠可用 301。GET 与 HEAD 必须一致，同源目标及查询串必须匹配，目标内容仍须通过。默认要求 308 |
| `ignoreNonce` | 仅比较 HTML 时去除 script 与 style 上的 nonce 属性。不会验证 CSP 本身 |
| `ignoreMeta` | 仅按指定 name 忽略 head 下只有 name、content 属性的 meta。带 http-equiv 或事件属性的标签仍会失败 |
| `scriptComments` | JS 原字节必须是完整前缀。只允许在末尾追加一个精确匹配的块注释，格式为换行、`/* local edge marker */`、换行。换行均为 LF。CSS 和直接声明的 asset 不享受该例外 |

例如，GitHub Pages 的项目站点可以在规则表顶层设置 `"deployment": { "allowDirectory301": true }`。该设置不允许用 200 代替跳转，也不改变 `/docs/index.html` 的规范化要求。没有部署重写规则的站点应验证真实目录入口，例如 `/demo/app/#/settings`，并单独核对项目是否依赖 History 路由。

允许的差异在 `differences` 和 `warnings` 留证，仍会继续验证浏览器视图。加 `--strict` 可临时关闭上述所有豁免。正文变化、入口地址替换、脚本代码变化、CSS 字节变化或 MIME 异常仍会失败。不能用放宽部署校验解决错误业务数据。

## 如何处理失败

| 现象 | 优先排查 |
| --- | --- |
| `/settings` 预计 SPA，实际 308 到静态页 | 移动同名静态页面。根 Hash 书签还要检查是否新增了静态首页 |
| `/help/desk` 应进 SPA，却变成 404 | 收窄 `staticScopes`，核对 `spa.scope` 和真实文件路径 |
| 登录页返回 200，实际收到 `index.html` 静态首页 | 对照当前 `spa.fallback`。静态首页与根 SPA 共存时，Nginx 的回退通常应为 `/__spa.html` |
| 请求静态文章却收到 SPA 外壳 | 先检查文件和代理重写顺序。旧用户还应检查 Workbox 导航回退是否排除了静态范围 |
| 正文匹配，脚本收到 HTML 200 | 排查脚本 URL、缓存和缺失资源回退。资源缺失应返回 404 |
| HTTP 通过，但浏览器视图错误 | 核对懒加载、路由守卫、旧 Worker、客户端跳转和 CSS。真实登录和多步骤交互仍需业务端到端测试 |

该检查要求使用实际部署的同一份构建产物。宿主改写 HTML 或脚本时，请先查明差异来源。只应为可解释的变换添加例外。
