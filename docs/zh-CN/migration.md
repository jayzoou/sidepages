# 迁移到 SidePages 1.1

[English](../en/migration.md) · [中文首页](quick-start.md)

## 从 0.5 升级

使用原框架入口、默认选项及 `version: 1` 清单的项目无需更换导入路径。保留已有 Vite 框架插件和 Router。先在分支或独立目录保留原锁文件、部署配置与原站完整产物，便于整站回滚。

1. 在应用根目录安装 SidePages 1.x。

   ```sh
   npm install -D sidepages@1
   ```

2. 检查 Vite 配置与站点地址。使用 `/site/` 等规范绝对路径。双斜杠、点段、查询串和片段会被拒绝。使用有效的 `spa: { scope: '/app/' }`，避免错误选项或占用 API、资源和 Vite 路径。纯静态模式移除 spa 和 staticScopes。
3. 检查页面和资源。不要把 `index.html` 用作页面路径段。修正 public 文件名大小写，关闭 build.copyPublicDir 时改用静态 import 或外部资源地址。清除静态 HTML 中的模块预加载与脚本预加载。水合数据仅使用标准 JSON 值。
4. 运行类型检查、构建和预览。核对 `dist/sidepages.json` 的 base、pages、spa.fallback、staticScopes 和 notFound。重新生成 Apache 规则或重新打包 Worker，保持清单和静态文件来自同一次构建。
5. 先验证预览，再验证测试域名。使用 GET 和 HEAD 检查静态页面、缺尾斜杠重定向、查询串、未知静态地址、缺失资源、SPA 深链接和 API。禁用 JS 确认文章可读，启用 JS 后检查交互页。上线时一起切换文档、资源、清单和路由配置，保留旧的哈希资源供缓存中的页面使用。

## 从较早的 1.0 候选包升级

重新生成部署配置。带点的用户名与版本号可进入 SPA，已知资源后缀和资源目录仍受保护。如果应用还使用特殊资源后缀，请在宿主层先行处理。显式拒绝 HTML 的请求不再回退到 SPA。开发服务按 URL 匹配并加载数据，完整路径冲突和水合目标以构建检查为准。

## 从更早的 SidePages 版本升级

- 0.1 的固定页面可直接沿用。增加动态模板时提供同名数据文件，参数必须与每个路径段匹配。
- 0.2 和 0.3 的页面默认保持无交互。Vue 使用 `sidepages/vue` 与官方 Vue 插件。React 仍使用 `sidepages/react`。每个应用只注册一个适配器。
- 0.4 的选择性水合路径保留原值。白名单使用不含 base 的规范 URL。水合会公开全部 props，复查未显示在正文里的字段。

## 从 vite-react-static 迁移

SidePages 是独立包。保留 Vite 和已有 SPA，把需要预生成的页面提取为允许在 Node 中渲染的组件，放入 `src/static-pages/`。仅有静态站时使用 `pages({ mode: 'static' })`。数据改为同名 `.data.ts` 中的 load 或 getStaticPaths。使用 Vite 的 dev、build、preview 命令。原来的 CLI、客户端 API 和图片优化功能均不包含在内。所需图片处理由项目自行选择。跨 SPA 与静态页面时使用原生链接，并相应调整生产重写。

参见 [公共 API](api.md) 与 [README](quick-start.md)。

## 从旧版 Vite 项目升级

保留原锁和构建产物。先运行 `npm ls vite react react-dom vue @vitejs/plugin-react @vitejs/plugin-vue` 检查实际版本。一起调整 Vite、适配器和 CSS 插件的 peer 范围。然后运行 `npm install --package-lock-only`，审阅锁文件，再用 `npm ci` 和生产预览验证。出现 `ERESOLVE` 时定位冲突的插件，避免强制安装。暂不能升级工具链时保留原构建命令。

## 从 1.0.1 升级到 1.1.0

开启新功能前，先禁用 JS 检查原静态正文，对照路由、历史跳转与页面元数据。

保留原配置和 v1 清单。仅对确定性页面启用 `renderCache`。已有 MDX 编译器的站点可以配置 `pages({ dir: 'pages', mdx: 'external' })`，通过 `wrap` 和 `resolvePage` 复用布局与路由。无法按目录推导 URL 时使用[显式入口](api.md)。保留原 URL 表、路由、静态跳转和元数据测试。回退时同时恢复旧锁、旧配置和对应产物。
