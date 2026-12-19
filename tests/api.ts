// Compiled against each isolated consumer with its selected adapter.
import pages, {
  type Options,
  type PageEntry,
  type ResolvedPage,
  type HeadOnly,
  type PageData,
  type PageHead,
  type StaticPath,
} from 'sidepages/react'
import { apacheRules, staticHandler, type Manifest, type ReadAsset } from 'sidepages/deploy'
import type { Plugin } from 'vite'

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false
type Check<T extends true> = T

type OptionsV1 = {
  mode?: 'hybrid' | 'static'
  dir?: string
  spa?: { scope: string }
  staticScopes?: string[]
  hydrate?: boolean | string[]
}
type HeadV1 = { title?: string; description?: string; canonical?: string }
type Props = { price: number }
type ManifestV1 = {
  version: 1
  base: string
  pages: Record<string, string>
  staticScopes: string[]
  spa: { scope: string; fallback: string } | null
  notFound: string | null
}
type OptionsV11 = OptionsV1 & {
  mdx?: boolean | 'external'
  /** Persist built-in MDX transforms in Vite cacheDir during builds. @default true */
  mdxCache?: boolean
  renderCache?: string
  /** Pages per isolated worker on large builds. False keeps rendering on the main thread. */
  renderBatchSize?: number | false
  indexNames?: readonly string[]
  wrap?: string
  resolvePage?: (
    page: Readonly<Pick<PageEntry, 'path' | 'source'>>,
  ) => Pick<PageEntry, 'head' | 'wrap'> | false | undefined
  entries?: () => readonly PageEntry[] | Promise<readonly PageEntry[]>
  document?: { lang?: string; viewport?: string; icon?: string }
  onPagesResolved?: (pages: readonly ResolvedPage[]) => void | Promise<void>
}
type HeadV11 = { lang?: string; robots?: string; title?: string; description?: string; canonical?: string }
type Contract = [
  Check<OptionsV1 extends Options ? true : false>,
  Check<HeadV1 extends PageHead ? true : false>,
  Check<Equal<Options, { [K in keyof OptionsV11]: OptionsV11[K] }>>,
  Check<Equal<typeof pages, (options?: Options) => Plugin>>,
  Check<Equal<PageHead, HeadV11>>,
  Check<Equal<HeadOnly, { head: HeadV11; props?: never }>>,
  Check<Equal<PageData<Props>, { props: Props; head?: HeadV11 }>>,
  Check<Equal<StaticPath<Props>, { props: Props; head?: HeadV11; params: Record<string, string> }>>,
  Check<Equal<Manifest, ManifestV1>>,
  Check<Equal<ReadAsset, (file: string) => Response | null | Promise<Response | null>>>,
  Check<
    Equal<
      typeof staticHandler,
      (site: ManifestV1, read: ReadAsset) => (req: Request) => Promise<Response | null>
    >
  >,
  Check<Equal<typeof apacheRules, (site: ManifestV1) => string>>,
]

// @ts-expect-error No automatic SPA route discovery.
pages({ router: true })
// @ts-expect-error Only concrete path arrays or booleans.
pages({ hydrate: '/calculator/' })
// @ts-expect-error Unknown deploy configuration.
pages({ spa: { scope: '/app/', fallback: 'x.html' } })
