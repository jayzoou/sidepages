# SidePages 1.2 开发版 · 检查旧路由和部署结果

[示例清单](../examples/route-check.json) · [实现](../scripts/check.mjs) · [回归结果](validation-1.2-dev.zh-CN.md)

应用里点击“设置”一切正常，刷新后却出现另一个标题为 Public 的页面。两次都可能返回 HTTP 200。要识别这种问题，需要先明确哪些地址属于原 SPA，然后验证服务器实际交付的文件，最后确认浏览器挂载出了正确的视图。

## 快速试用

当前检查器是仓库中的独立 Node 工具。Node.js 版本要求与项目相同，至少为 22.12。先在 SidePages 仓库根目录执行以下命令。

```sh
npm ci
npm run build:check
npm run build:examples
node local-pack/sidepages-check.mjs --dist examples/react-hybrid/dist --routes examples/route-check.json
node local-pack/sidepages-check.mjs --dist examples/vue-hybrid/dist --routes examples/route-check.json
```

将生成的 `local-pack/sidepages-check.mjs` 复制到业务仓库的 `tools/` 下即可使用。离线检查和 HTTP 检查不依赖业务仓库安装 Playwright。该脚本不在插件的 npm 安装包中。它不改 Vite 配置、不执行 Router 定义、不修改构建产物。已有的 v1 清单也能使用。

### 1. 为原 SPA 建立受保护地址表

使用明确的 URL 样本。例如在项目根目录创建 `routes.json`，将设置页、登录回调、帮助中心、旧页面和静态资源分别列出。只使用测试参数。

```json
{
  "staticPrefixes": ["/help/"],
  "routes": [
    { "url": "/settings", "expect": "spa", "view": { "selector": "main h1", "text": "应用设置" } },
    { "url": "/callback?state=example", "expect": "spa" },
    { "url": "/help?from=app#billing", "expect": "static", "text": "帮助文档" },
    { "url": "/help/retired/", "expect": "404" },
    { "url": "/assets/missing.js", "expect": "404" },
    { "url": "/health.txt", "expect": "asset", "mime": "text/plain" }
  ]
}
```

- `url` 使用以 `/` 开头、不含 Vite base 的站内地址。基路径只加一次。查询串用于验证跳转是否保留参数。片段只传给浏览器，因此 `/#/settings` 和 `/` 共用同一份 HTML。动态路由请提供具体地址，例如 `/team/42`。
- `expect` 指定所有权。可选 `spa`、`static`、`404`、`asset`。资源必须填写 `mime`，只写媒体类型。API、代理和保留路径单独验证。检查器不会将这些请求当作 SPA 成功。
- `text` 在构建和部署两端检查 HTML 正文片段，区分大小写并折叠空白。标题、脚本、样式、模板、`noscript` 和带 `hidden` 属性的内容不能代替正文。这个检查不计算 CSS，不执行 JavaScript。
- `view` 适用于依赖 JavaScript 的界面。选择只对应一个可见元素的选择器，文本须在折叠空白后完全相同。应选具体页面特有的标识。例如在两个视图共用同一个页面标题时，选择对应的二级标题。
- `staticPrefixes` 是允许增加静态页面的前缀，只减少新页面提示。它不会修改 `staticScopes` 或豁免已保护的地址。

### 2. 构建后在 CI 中拦截冲突

```sh
npm run build
node tools/sidepages-check.mjs --routes routes.json --dist dist
```

默认不联网。读取 `dist/sidepages.json`，复用生产路由判定，检查规范跳转、静态作用域、真实文件优先级、回退文件与可选正文。首次接入不需要旧清单。可增加以下参数。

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

- **HTTP** 分别发送 GET、HEAD。对清单预测的 308 校验同源 Location、路径和查询串，再独立请求预测的目标。不会跟随服务器返回的任意地址。校验状态、MIME 和解析后的 HTML 结构、文本、属性、脚本及水合数据。普通注释和属性顺序变化不会误判。对同源、base 内、由本地 HTML 引用的 JS 入口，再核对脚本状态、MIME 和文件字节。相同入口在一次检查中复用结果。每个 HTTP 请求超时 10 秒，单份响应体最多 8 MiB。
- **浏览器** 仅对声明了 `view` 且前序检查通过的地址启动视图检查。使用新上下文，分别直达和刷新，核对最终 URL、文档状态、可见元素和文字。报告标记响应是否由 Service Worker 提供。没有 `view` 的 SPA 请求最多证明外壳和入口正确。检查旧用户缓存时需在预先装好 Worker 的上下文重放，见[真实浏览器测试](../tests/check-browser.mjs)。
- **数据保护** 只在明确可信的测试站开启浏览器。浏览器会运行站点脚本和加载其依赖。报告隐藏地址中的查询和片段，不输出完整正文或响应头。路径、源码名、选择器配置以及服务端访问日志仍可能包含业务信息。请用合成数据，并将配置与报告留在私有仓库或 CI。

## 如何处理失败

| 现象 | 优先排查 |
| --- | --- |
| `/settings` 预计 SPA，实际 308 到静态页 | 移动同名静态页面。根 Hash 书签还要检查是否新增了静态首页 |
| `/help/desk` 应进 SPA，却变成 404 | 收窄 `staticScopes`，核对 `spa.scope` 和真实文件路径 |
| 登录页返回 200，实际收到 `index.html` 静态首页 | 对照当前 `spa.fallback`。静态首页与根 SPA 共存时，Nginx 的回退通常应为 `/__spa.html` |
| 请求静态文章却收到 SPA 外壳 | 先检查文件和代理重写顺序。旧用户还应检查 Workbox 导航回退是否排除了静态范围 |
| 正文匹配，脚本收到 HTML 200 | 排查脚本 URL、缓存和缺失资源回退。资源缺失应返回 404 |
| HTTP 通过，但浏览器视图错误 | 核对懒加载、路由守卫、旧 Worker、客户端跳转和 CSS。真实登录和多步骤交互仍需业务端到端测试 |

该检查要求使用实际部署的同一份构建产物。若宿主注入 nonce、统计标签、动态内容，或改写脚本字节，即使页面看起来一致也可能报告差异。先核对差异来源。这里没有自动放宽校验或改写服务器规则。
