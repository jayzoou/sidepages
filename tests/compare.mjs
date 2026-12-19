import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { basename } from 'node:path'
import assert from 'node:assert/strict'

// Compare complete benchmark runs. Keep single measurements visible but
// separate from the repeatable 15% review threshold in the design.
function load(file) {
  const [header, ...rows] = readFileSync(file, 'utf8').trim().split('\n').map(JSON.parse)
  const [sizes, repeats] = header.command.split(' -- ')[1].split(' ')
  const counts = sizes.split(',').map(Number)
  const frameworks = header.frameworks ?? ['react', 'vue']
  const kinds = header.kinds ?? ['dynamic', 'individual']
  const caches = kinds.some((k) => k.startsWith('shared-'))
    ? ['cold', 'warm', 'lazy', 'common']
    : kinds.some((kind) => kind.endsWith('-edit') || kind.endsWith('-incremental'))
      ? ['cold', 'warm', 'edit']
      : ['cold', 'warm']
  const total = counts.length * frameworks.length * kinds.length * caches.length
  const groups = new Map()
  assert.equal(rows.length, total * Number(repeats), 'Incomplete run: ' + file)
  for (const row of rows) {
    assert.ok(!row.error, file + ' contains failures')
    assert.equal(row.html, row.count)
    assert.equal(row.js, 0)
    assert.deepEqual(row.builds, ['client', 'ssr'])
    assert.ok(
      Number.isFinite(row.ms) && row.ms > 0 && Number.isFinite(row.peakTreeKiB) && row.peakTreeKiB >= 0,
    )
    assert.ok(
      frameworks.includes(row.framework) &&
        kinds.includes(row.kind) &&
        caches.includes(row.cache) &&
        counts.includes(row.count),
    )
    const id = [row.framework, row.kind, row.count, row.cache].join('/')
    if (!groups.has(id)) groups.set(id, [])
    groups.get(id).push(row)
  }
  assert.equal(groups.size, total)
  for (const records of groups.values()) {
    assert.deepEqual(
      records.map((row) => row.run),
      Array.from({ length: Number(repeats) }, (_, i) => i + 1),
    )
  }
  return { header, groups }
}
function median(rows, key) {
  const sorted = rows.map((row) => row[key]).sort((a, b) => a - b)
  return (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2
}
// A historical lock can prove a transitive compiler was already identical
// before it became a direct dev dependency. Keep strict checks by default.
function versions(header, kinds) {
  const versions = { ...header.versions }
  const file = process.env.SIDEPAGES_BASELINE_LOCK
  if (!file || kinds?.some((kind) => kind.startsWith('mdx'))) return versions
  if (!versions.rolldown) {
    const data = readFileSync(file)
    assert.equal(createHash('sha256').update(data).digest('hex'), header.lock, 'Wrong baseline lock')
    versions.rolldown = JSON.parse(data).packages['node_modules/rolldown'].version
  }
  if (header.compiler) assert.equal(header.compiler, versions.rolldown)
  // Standard component cases never load the optional MDX compiler.
  delete versions['@mdx-js/rollup']
  return versions
}

const paired = process.argv[2] === '--paired'
const [candidate, ...references] = process.argv.slice(paired ? 3 : 2)
assert.ok(candidate && references.length, 'Expected candidate and baseline JSONL files')
const { header, groups } = load(candidate)
const baseline = new Map()
for (const file of references) {
  const sample = load(file)
  if (paired) {
    assert.equal(references.length, 1, 'Paired comparison needs one baseline')
    assert.ok(
      header.invocations && sample.header.invocations && header.harness && sample.header.harness,
      'Use interleaved benchmark archives',
    )
    assert.equal(header.invocations.length, sample.header.invocations.length)
  }
  if (header.harness && sample.header.harness)
    assert.equal(sample.header.harness, header.harness, 'Benchmark input differs')
  for (const key of ['cpu', 'cores', 'ram', 'node', 'platform', 'release', 'arch'])
    assert.deepEqual(sample.header[key], header[key], key + ' differs')
  assert.deepEqual(
    versions(sample.header, sample.header.kinds),
    versions(header, header.kinds),
    'versions differ',
  )
  for (const [id, rows] of sample.groups) {
    assert.ok(!baseline.has(id), 'Overlapping baseline: ' + id)
    baseline.set(id, rows)
  }
}
console.log('# 构建基准对照 · ' + header.version + '\n')
const link = (f) => '[' + basename(f) + '](results/' + basename(f) + ')'
console.log('本轮使用 ' + link(candidate) + '，历史对照使用 ' + references.map(link).join('、') + '。\n')
console.log(
  '变化率按中位数计算，正值代表耗时或内存增加。两组各至少五次时，任一指标增加超过 15% 标记复测。单次历史压力样本仅供参考。\n',
)
console.log(
  '| 框架 | 输入 | 页数 | 缓存 | 样本数（历史 / 本轮） | 耗时变化 | 峰值内存变化 | 结论 |' +
    (paired ? ' 同轮耗时变化中位数 | 更快轮数 |' : ''),
)
console.log('| --- | --- | ---: | --- | ---: | ---: | ---: | --- |' + (paired ? ' ---: | ---: |' : ''))
for (const [id, rows] of groups) {
  const prev = baseline.get(id) ?? baseline.get(id.replace('-incremental/', '-edit/'))
  assert.ok(prev, 'Missing baseline: ' + id)
  if (rows[0].kind.endsWith('-incremental') || rows[0].kind === 'individual-edit')
    assert.equal(new Set([...prev, ...rows].map((row) => row.bytes)).size, 1, 'Output bytes differ: ' + id)
  const change = ['ms', 'peakTreeKiB'].map((key) => {
    if (key === 'peakTreeKiB' && [...prev, ...rows].some((row) => row.peakTreeKiB === 0)) return NaN
    const ref = median(prev, key)
    assert.ok(ref > 0 && median(rows, key) > 0, 'Missing median for ' + key)
    return 100 * (median(rows, key) / ref - 1)
  })
  const matched = []
  if (paired) {
    assert.equal(rows.length, prev.length)
    assert.equal(header.invocations.length, rows.length)
    const ratios = rows.map((row, i) => ({ delta: 100 * (row.ms / prev[i].ms - 1) }))
    matched.push(
      median(ratios, 'delta').toFixed(1) + '%',
      ratios.filter((r) => r.delta < 0).length + '/' + rows.length,
    )
  }
  const status =
    Math.min(prev.length, rows.length) < 5
      ? '观察'
      : change.some((v) => v > 15)
        ? '复测'
        : change.some(Number.isNaN)
          ? '缺样'
          : '通过'
  const { framework, kind, count, cache } = rows[0]
  console.log(
    '| ' +
      [
        framework,
        (kind.startsWith('shared-')
          ? '共享'
          : kind.startsWith('vue-file')
            ? 'Vue 文件配置'
            : kind.startsWith('mdx')
              ? 'MDX'
              : kind === 'dynamic'
                ? '动态'
                : '独立') + (kind.endsWith('-incremental') ? '（页面缓存）' : ''),
        count,
        cache === 'lazy'
          ? '改懒加载分支'
          : cache === 'common'
            ? '改公共模块'
            : cache === 'edit'
              ? '改一页'
              : cache === 'cold'
                ? '冷'
                : '暖',
        prev.length + ' / ' + rows.length,
        ...change.map((v) => (Number.isNaN(v) ? '缺样' : v.toFixed(1) + '%')),
        status,
        ...matched,
      ].join(' | ') +
      ' |',
  )
}
