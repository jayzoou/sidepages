# 部署

[English](../en/deployment.md) · [中文首页](../../README.zh-CN.md)

只部署应用的 `dist/`。构建会输出公开的 `sidepages.json` 路径清单。生产托管平台不会自动读取这个文件，需要按其内容配置规则。开发和预览直接使用同一套路径判定。

1. 放行已有静态资源和 API。缺失脚本、样式等资源应返回 404。
2. 对已生成页面将 `/help` 和 `/help/index.html` 重定向到 `/help/`，保留查询串。返回对应的目录首页。
3. 在 `staticScopes` 中未找到的页面使用 404 状态码，若有 `404.html` 则将其作为错误正文。
4. 仅将 `spa.scope` 内的其余 HTML 导航重写到 `spa.fallback`。纯静态站的 `spa` 为空。其余请求返回 404。

| 配置 | 静态首页 | SPA 回退文件 |
| --- | --- | --- |
| 默认混合，无静态首页 | 无 | `index.html` |
| 默认混合，有静态首页 | `index.html` | `__spa.html` |
| SPA 限定在 `/app/` | 可选 | `app/index.html` |
| 纯静态 | 可选 | 无 |

插件无法发现应用路由表里声明的同名地址。静态 URL 优先，请检查构建清单。静态首页存在时避免将 SPA 深链接重写到它。生产环境仍需按设计文档 `docs/sidepages-design.zh-CN.md` 的请求矩阵验收。

纯静态博客可参考 Nginx 示例 `examples/static-blog/nginx.conf`。该示例仅适用于域名根路径，部署目录为 `/srv/sidepages-blog`。复制 `examples/static-blog/dist/` 的内容到站点目录。用浏览器打开 `/blog/first-post/`，检查 `/blog/first-post?ref=home` 是否保留参数跳转到带斜杠的地址，并确认 `/blog/missing/` 返回 404。混合站还要按清单设置 SPA 回退。

### Nginx 混合站

在 `http {}` 中加载 mime.types 后引入[混合站配置](../../examples/nginx/hybrid.conf)。它适用于根路径部署、默认根 SPA 和 `staticScopes: ['/help/']`。修改监听地址、root 和 API 占位规则。有静态首页时将 @spa 的回退文件改为 /__spa.html。没有 404.html 时移除末尾两条错误文档规则。部署前运行 `nginx -t`。此模板按文件系统查找目录首页，仅用于上述布局。其他 base、SPA 前缀及静态范围请按清单调整。

混合站允许 /users/jay.z 和 /versions/1.2 等含点路由。常用资源后缀和 /assets/ 受保护，额外资源类型请在宿主层显式处理。SPA 回退按 text/html、text/*、*/* 的优先级判断 Accept，例如 `text/html;q=0, */*` 不进入 SPA。

### Apache 2.4

用 `sidepages/deploy` 从当前构建的清单生成目录级规则。生成器只返回文本，不修改服务器或已有配置。下面的脚本在站点根目录执行，遇到同名文件会停止。

```js
// deploy.mjs
import { readFile, writeFile } from 'node:fs/promises'
import { apacheRules } from 'sidepages/deploy'

const site = JSON.parse(await readFile('dist/sidepages.json', 'utf8'))
await writeFile('dist/.htaccess', apacheRules(site), { flag: 'wx' })
```

运行 `vite build && node deploy.mjs`，将产物连同隐藏文件放在对应的站点目录。若 base 为 `/site/`，映射到服务器文档根下的 `site/`。服务端需启用 mod_rewrite、mod_dir 和正确的 MIME 类型，允许目录覆盖 FileInfo、Indexes、Options，并启用 FollowSymLinks 或等效设置。已有反向代理和 API 在更外层配置。首次部署先在独立目录验收。

Apache 按清单逐条生成规范路径规则，适合中小站点。大规模动态站点优先采用下方的映射查询。Apache 的 base 和 SPA 回退目录限常规 ASCII 路径，不能生成时会报错。Apache 可能输出同源绝对 Location、小写百分号编码或在请求进入规则前拦截非法 URL。更新页面集合后需重新生成规则。

### Fetch / Worker 静态文件适配器

`staticHandler(manifest, read)` 适用于实现 Fetch API 的环境。以下假设部署系统把路径清单与入口一起打包，把 `dist/` 的文件按相对路径上传到名为 FILES 的对象存储。

```js
import { staticHandler } from 'sidepages/deploy'
import site from './dist/sidepages.json' with { type: 'json' }

export default {
  async fetch(request, env) {
    const serve = staticHandler(site, async (file) => {
      const object = await env.FILES.get(file)
      if (!object) return null
      const headers = new Headers()
      object.writeHttpMetadata(headers)
      return new Response(object.body, { headers })
    })
    return (await serve(request)) ?? new Response(null, { status: 404 })
  },
}
```

`read` 必须精确查找文件，返回带正确 Content-Type 的 Response 或 null。不要给存储层再设 SPA 回退。只允许读取公开产物。API、非 GET/HEAD、base 以外的请求返回 null，可接入已有代理。请先在最外层处理项目自定义代理前缀。适配器不会在服务器运行 React、Vue 或页面加载函数。私有 Sites 验收使用的是合成产物的内存文件表，未连接示例中的对象存储。

### 部署检查

构建会检验路径清单、回退文件、生成的 CSS 与水合入口，并检查静态文档中常见的本地图片、媒体与样式引用。业务链接、外部资源、CDN 配置、代理和托管商的重写逻辑仍需单独验证。真实部署后请重放 R01–R12 `docs/sidepages-design.zh-CN.md#routing`，特别检查子目录下的资源 URL、HEAD、308 和 404。已验证的具体环境和限制见源码仓库的兼容矩阵 `docs/validation-1.0-final.zh-CN.md`。
