import initial from '../../../docs/results/bench-1797628822904.jsonl?raw'
import repeat from '../../../docs/results/bench-1797629798236.jsonl?raw'
import log from '../../../docs/results/final-release.log?raw'
import packageInfo from '../../node_modules/sidepages/package.json'

// Precomputed in the build only. The interactive demos never import this module.
type Sample = {
  framework: string
  kind: string
  count: number
  cache: string
  ms: number
  html: number
  js: number
}
const rows = (file: string): Sample[] =>
  file
    .trim()
    .split('\n')
    .slice(1)
    .map((line) => JSON.parse(line))
const samples = rows(initial)
export const sizes = [10, 100, 1000, 10000]
export function median(framework: string, count: number, kind = 'dynamic', retest = false) {
  const group = (retest ? rows(repeat) : samples)
    .filter((r) => r.framework === framework && r.kind === kind && r.count === count && r.cache === 'cold')
    .sort((a, b) => a.ms - b.ms)
  if (group.length !== 5 || group.some((r) => r.html !== count || r.js !== 0))
    throw Error('Invalid benchmark group')
  return group[2].ms
}
export const scripts = Array.from(
  log.matchAll(/\{"spa":.+\}/g),
  (m) => JSON.parse(m[0]) as { spaDelta: number; calcDelta: number; jsonBytes: number },
).slice(-2)
export const paint = Array.from(
  log.matchAll(/\{"bytes":.+manualTimes.+\}/g),
  (m) => JSON.parse(m[0]) as { manualTimes: number[]; articleTimes: number[] },
)
export const blogDelta = Array.from(
  log.matchAll(/SPA first JS gzip bytes .+?: (\d+), (\d+)/g),
  (m) => Number(m[2]) - Number(m[1]),
).slice(-2)
export const dependencyCount = Object.keys(packageInfo.dependencies).length
if ([scripts, paint, blogDelta].some((rows) => rows.length !== 2))
  throw Error('Expected React and Vue measurements')
// Compressed length of the sidepages@1.0.0 tarball from the npm registry.
export const packageSize = (40674 / 1024).toFixed(1)
