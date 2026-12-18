# SidePages 1.0 公共 API

[English](../en/api.md) · [中文首页](../../README.zh-CN.md)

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
