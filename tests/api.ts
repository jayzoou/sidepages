// Compiled against each isolated consumer with its selected adapter.
import pages, {
  type Options,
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
type Contract = [
  Check<Equal<Options, OptionsV1>>,
  Check<Equal<typeof pages, (options?: OptionsV1) => Plugin>>,
  Check<Equal<PageHead, HeadV1>>,
  Check<Equal<HeadOnly, { head: HeadV1; props?: never }>>,
  Check<Equal<PageData<Props>, { props: Props; head?: HeadV1 }>>,
  Check<Equal<StaticPath<Props>, { props: Props; head?: HeadV1; params: Record<string, string> }>>,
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
