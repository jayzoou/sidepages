# SidePages 1.1 公共 API

[English](../en/api.md) · [中文首页](quick-start.md)

1.x 保持本文的导入路径、类型、默认行为和清单版本兼容。修复违反契约的行为或拒绝原本未支持的输入时会提供迁移说明。使用 ESM，应用只需选择一个框架入口。实现目录、虚拟模块 ID、哈希文件名、诊断事件和报错文案不属于公共 API。

## 插件

```ts
import pages, { type Options, type PageHead, type HeadOnly, type PageData, type StaticPath } from 'sidepages/react'
// Vue 项目将导入路径改为 sidepages/vue
import type { Plugin } from 'vite'

const options: Options = {
  mode: 'hybrid',
  dir: 'src/static-pages',
  spa: { scope: '/' },
  staticScopes: [],
  hydrate: false,
}
const plugin: Plugin = pages(options)
```

两个适配器的默认导出都是 `pages(options?: Options): Plugin`。在官方框架插件后注册一次。上例列出混合模式默认值。纯静态使用 `pages({ mode: 'static' })`，省略 `spa` 和 `staticScopes`。

| 字段 | 类型 | 约束 |
| --- | --- | --- |
| mode | `'hybrid' \| 'static'` | 混合模式保留原 SPA，纯静态模式至少要生成一个页面 |
| dir | `string` | Vite 根下的子目录，React 扫描 .tsx 和 .jsx，Vue 扫描 .vue |
| spa | `{ scope: string }` | 非根范围与静态页及静态专区互斥，按完整路径段匹配。Router 的 base 由应用配置 |
| staticScopes | `string[]` | 只为指定范围内的未知页面保留 HTTP 404 |
| hydrate | `boolean \| string[]` | 默认关闭。true 选择所有普通页面。数组匹配展开后的规范 URL，含尾斜杠，排除 base、查询串和片段 |

页面 URL 相对站点根。Vite base 使用 `/` 或 `/site/` 等绝对路径。参数值先规范为 NFC 再逐段编码。使用清单中的 URL 选择中文页。不要将 SPA 范围放到 `/assets/`、`/api/` 或 Vite 内部路径下。已生成静态页优先于根 SPA。根级 404 仅作为错误文档，不水合。根入口 `sidepages` 和深层导入不受支持。

## 页面数据

```ts
interface PageHead {
  title?: string
  description?: string
  canonical?: string
}
interface HeadOnly {
  head: PageHead
  props?: never
}
interface PageData<Props extends object = Record<string, unknown>> {
  props: Props
  head?: PageHead
}
interface StaticPath<Props extends object = Record<string, unknown>> extends PageData<Props> {
  params: Record<string, string>
}
```

同名 `.data.ts` 为可选的固定页数据入口，导出 `load()` 返回 PageData 或仅含元数据的 HeadOnly。动态页必须提供同名数据入口，导出 `getStaticPaths()` 返回 StaticPath 数组。两者均可返回 Promise，构建时各执行一次，等待上限为 30 秒。每个动态参数提供一个未经编码的非空单段字符串。组件默认导出，只接收 props。数据 head 按字段覆盖页面值。水合 props 必须可无损 JSON 往返且全部允许公开。

固定页不需要传参时，可以只设置标题。

```ts
// src/static-pages/help.data.ts
import type { HeadOnly } from 'sidepages/react'
export function load(): HeadOnly {
  return { head: { title: '帮助中心' } }
}
```

## 部署

```ts
import { staticHandler, apacheRules, type Manifest, type ReadAsset } from 'sidepages/deploy'
```

| 导出 | 契约 |
| --- | --- |
| Manifest | 构建生成的 `sidepages.json` 的类型。只使用可信构建产物 |
| ReadAsset | `(file: string) => Response \| null \| Promise<Response \| null>`，精确读取相对输出路径，文件不存在返回 null |
| staticHandler | `(site: Manifest, read: ReadAsset) => (request: Request) => Promise<Response \| null>`，可复用。交还宿主处理时返回 null，清单指定的页面丢失时抛错 |
| apacheRules | `(site: Manifest) => string`，生成 Apache 2.4 目录规则。要求简单 ASCII base 与 SPA 回退文件名，不主动写文件 |

```ts
interface Manifest {
  version: 1
  base: string
  pages: Record<string, string>
  staticScopes: string[]
  spa: { scope: string; fallback: string } | null
  notFound: string | null
}
```

清单 URL 含首尾斜杠，不包含 base。输出文件值相对部署目录，已解码且不含前导斜杠。托管层需自行提供 MIME 类型、代理和缓存策略。用户可访问所有部署文件。仅将公开资源放入部署目录。

## 1.1.0 新增选项

1.0.1 请使用上面的 API。

### MDX 目录

项目安装 `@mdx-js/rollup@^3.1.0` 作为开发依赖后，在 React 或 Vue 框架插件之后使用以下配置。

```ts
pages({ mode: 'static', dir: 'pages', mdx: true })
```

此时 `pages/Index.mdx` 生成首页，`pages/help.mdx` 生成 `/help/`。只编译受信任的项目源码。普通项目无需安装 MDX。已有编译插件的项目使用 `mdx: 'external'`，保留原 remark、rehype 和组件配置。Vue 外部编译器需设置 `jsxImportSource: 'vue'`。不要同时启用两个编译器。

- 扫描保留框架扩展名，MDX 默认识别 index、Index 两种索引名。其他扩展仍只识别 index。`indexNames` 指定所有类型使用的文件名列表，省略后缀。输出冲突会中止构建。
- `wrap` 指定相对 root 的包装工厂。同步的 `resolvePage({ path, source })` 可返回 `{ wrap, head }`、undefined 或 false 跳过文件。source 相对 root，path 不含 base，404 使用 /404.html。动态模板在枚举前解析一次，回调和包装器收到模板路径（例如 `/posts/[slug]/`），每个 URL 的 props 和 head 由数据文件提供，数据文件中的同名字段优先。
- `entries` 自行指定来源和路径，可使用 mdx 编译选项。目录专用的 dir、wrap、indexNames 和 resolvePage 与 entries 互斥。

### 显式入口与资源报告

```ts
pages({
  mode: 'static',
  mdx: true,
  document: { lang: 'en', viewport: 'width=device-width, initial-scale=1' },
  entries: () => [
    { path: '/', source: 'pages/Index.mdx', wrap: 'src/site.tsx', head: { lang: 'zh-CN', robots: 'noindex' } },
  ],
  hydrate: ['/'],
  onPagesResolved(rows) { console.table(rows) },
})
```

- 两个适配器均导出 `PageEntry` 和 `ResolvedPage`。`entries()` 返回只读数组或 Promise，与 `dir` 互斥。一次构建只枚举一次。开发时增删文件会重新枚举。
- `path` 使用规范编码，含首尾斜杠，省略 base、查询和片段。`source` 和可选 `wrap` 均为相对 Vite root 的文件，分别默认导出组件与 `({ path, Page }) => Component`。需要同名数据文件、动态模板或专用 404 时沿用目录扫描。
- `document` 支持 lang、viewport 和 icon。icon 使用含部署 base 的根路径或 HTTP(S) URL。组件提供的 viewport、图标优先。页面 head 可覆盖 lang 和 robots。水合页面避免在组件和配置中重复管理同一个标签。
- 构建阶段等待可选的 `onPagesResolved`。每项含 path、相对根目录的 source、HTML output、水合 entry、直接静态 imports、包含源模块且可静态到达的 chunks 和有序 css。产物相对 outDir，无水合时 entry 为 null 且两个 JS 列表为空。回调只读，部署清单不包含报告。

### 构建缓存和内存

- `mdx: true` 的构建默认缓存内置编译器的 JS 和源码映射。使用 `mdxCache: false` 关闭。开发服务器和 `mdx: 'external'` 由各自的插件处理。命中后仍会重新解析依赖、执行后续插件。
- 缓存位于 Vite 的 `cacheDir/sidepages`，仅在可信工作区复用，勿发布。按项目、框架与用途分开，使用源文件 ID、内容、编译器、锁文件、Node 和模式判断失效。每份快照最多 32 MiB，超过 1 MiB 的单条记录跳过。首次写入有开销。损坏或不可用时重新编译。自定义修改依赖但版本和锁文件不变时，请清理该缓存。
- 仅确定性页面建议开启 `renderCache: 'content-v1'`。默认关闭。构建按 URL、来源、base、水合状态、可复制 props、SSR 入口及其实际执行的静态和懒加载模块产物判断是否复用渲染结果。加载器、Vite 编译、元数据、资源、清单和 HTML 输出每次执行。环境变量、文件、接口或外部依赖变化时须更新版本键。依赖时钟、随机值或渲染副作用时请保持关闭。
- 默认按未命中页数分批，至少 2,500 页启用独立线程。共享模块每批 1,250 页，独立入口 2,500 页，无本地依赖的复用模板从 5,000 页起每批 5,000 页。可用并行度至少为 4 且无数据模块时最多并行两批。用 `renderBatchSize: 1000` 固定串行批次，或设为 `false` 保留主线程环境。含函数或访问器等不能保真复制的 props 时整站回到主线程，这些页面绕过缓存。分批不限制 Vite 编译和最终产物的内存。
- Vue 项目达到 2,500 个模板时，默认在子进程执行 SSR 编译，退出后再渲染。要求 Vite 文件配置、无内联插件、可复制的配置和关闭 MDX，其他项目沿用进程内编译。通过临时文件移交编译结果，会增加磁盘读写与启动时间。若插件依赖进程内状态或禁止创建子进程，使用 `renderBatchSize: false` 同时关闭编译隔离与渲染线程。
- 无水合的 Vue 纯静态目录站开启 `renderCache` 且已有清单时，可在 `buildEnd` 扫描，隔离编译可与 Vite 清理旧输出并行。请在此前生成源码，或关闭隔离。`entries` 与 `resolvePage` 保持原时序。
