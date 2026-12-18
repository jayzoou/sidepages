import { readFileSync } from 'node:fs'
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
  const total = counts.length * frameworks.length * kinds.length * 2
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
        ['cold', 'warm'].includes(row.cache) &&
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
const [candidate, ...references] = process.argv.slice(2)
assert.ok(candidate && references.length, 'Expected candidate and baseline JSONL files')
const { header, groups } = load(candidate)
const baseline = new Map()
for (const file of references) {
  const sample = load(file)
  for (const key of ['cpu', 'cores', 'ram', 'node', 'platform', 'release', 'arch', 'versions'])
    assert.deepEqual(sample.header[key], header[key], key + ' differs')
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
console.log('| 框架 | 输入 | 页数 | 缓存 | 样本数（历史 / 本轮） | 耗时变化 | 峰值内存变化 | 结论 |')
console.log('| --- | --- | ---: | --- | ---: | ---: | ---: | --- |')
for (const [id, rows] of groups) {
  const prev = baseline.get(id)
  assert.ok(prev, 'Missing baseline: ' + id)
  const change = ['ms', 'peakTreeKiB'].map((key) => {
    const ref = median(prev, key)
    assert.ok(ref > 0 && median(rows, key) > 0, 'Missing median for ' + key)
    return 100 * (median(rows, key) / ref - 1)
  })
  const status = Math.min(prev.length, rows.length) < 5 ? '观察' : Math.max(...change) > 15 ? '复测' : '通过'
  const { framework, kind, count, cache } = rows[0]
  console.log(
    '| ' +
      [
        framework,
        kind === 'dynamic' ? '动态' : '独立',
        count,
        cache === 'cold' ? '冷' : '暖',
        prev.length + ' / ' + rows.length,
        ...change.map((v) => v.toFixed(1) + '%'),
        status,
      ].join(' | ') +
      ' |',
  )
}
