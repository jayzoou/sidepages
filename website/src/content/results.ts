import standard from '../../../docs/results/1.1-standard.ndjson?raw'
import incremental from '../../../docs/results/1.1-vue-incremental.ndjson?raw'
import benchmark from '../../../docs/results/release-1.1.json'
import release from '../../../docs/results/release-1.1.3.json'
import packageInfo from '../../node_modules/sidepages/package.json'

// Package size tracks the current release. The historical timings keep their measured version.
export const benchmarkVersion = benchmark.version
if (release.version !== packageInfo.version || release.benchmarkVersion !== benchmarkVersion)
  throw Error('Check the installed SidePages version and benchmark source')

type Sample = {
  framework: string
  kind: string
  count: number
  cache: string
  ms: number
  html: number
  js: number
  peakTreeKiB: number
  renderStats?: { hits: number; misses: number }
}
function rows(file: string): Sample[] {
  const [header, ...data] = file.trim().split('\n')
  if (JSON.parse(header).version !== benchmarkVersion) throw Error('Unexpected benchmark version')
  return data.map((line) => JSON.parse(line))
}
function middle(group: Sample[], metric: 'ms' | 'peakTreeKiB' = 'ms') {
  const values = group.map((r) => r[metric]).sort((a, b) => a - b)
  if (
    values.length !== 5 ||
    values.some((n) => !Number.isFinite(n) || n <= 0) ||
    group.some((r) => r.html !== r.count || r.js !== 0)
  )
    throw Error('Invalid benchmark group')
  return values[2]
}

const samples = rows(standard)
export const sizes = [10, 100, 1000, 10000]
export function median(framework: string, count: number, kind = 'dynamic') {
  return middle(
    samples.filter(
      (r) => r.framework === framework && r.kind === kind && r.count === count && r.cache === 'cold',
    ),
  )
}
export const maxTime = Math.max(...sizes.flatMap((n) => [median('react', n), median('vue', n)]))

const vue = rows(incremental)
export const rebuilds = ['cold', 'warm', 'edit'].map((cache, index) => {
  const group = vue.filter(
    (r) =>
      r.cache === cache && r.framework === 'vue' && r.kind === 'vue-file-incremental' && r.count === 10000,
  )
  const hits = [0, 10000, 9999][index]
  if (group.some((r) => r.renderStats?.hits !== hits || r.renderStats.misses !== 10000 - hits))
    throw Error('Unexpected page cache results')
  return { cache, hits, ms: middle(group), peakMiB: Math.round(middle(group, 'peakTreeKiB') / 1024) }
})

export const { scripts, paint, blogDelta } = benchmark
if ([scripts, paint, blogDelta].some((rows) => rows.length !== 2))
  throw Error('Expected React and Vue measurements')
export const dependencyCount = Object.keys(packageInfo.dependencies).length
export const packageSize = (release.size / 1024).toFixed(1)
