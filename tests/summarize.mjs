import { readFileSync } from 'node:fs'
import { basename } from 'node:path'
import { strict as assert } from 'node:assert'
function stats(values, divisor = 1) {
  if (divisor === 1024 && values.includes(0)) return '缺样'
  const sorted = values.map((value) => value / divisor).sort((a, b) => a - b)
  const min = sorted[0],
    max = sorted.at(-1)
  const median = (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2
  const fmt = (x) => Number(x.toFixed(1))
  return sorted.length === 1 ? fmt(median) : fmt(median) + ' (' + fmt(min) + '–' + fmt(max) + ')'
}
console.log('# SidePages 构建基准样本\n')
console.log(
  '数值列按中位数（最小值–最大值）汇总。单次压力观察只显示单值。分阶段数据及运行环境保存在对应 JSONL 中。\n',
)
for (const file of process.argv.slice(2)) {
  const [header, ...samples] = readFileSync(file, 'utf8')
    .trim()
    .split('\n')
    .map((s) => JSON.parse(s))
  const failed = samples.filter((s) => s.error)
  console.log('## ' + header.version + ' · ' + header.date + '\n')
  console.log(
    '[' +
      basename(file) +
      '](results/' +
      basename(file) +
      ') · `' +
      header.command +
      '` · ' +
      failed.length +
      ' 次失败\n',
  )
  console.log('|框架|输入|页数|缓存|次数|耗时 ms|进程树峰值 MiB|产物 KiB|')
  console.log('|---|---|---:|---|---:|---:|---:|---:|')
  for (const group of Object.values(
    Object.groupBy(
      samples.filter((s) => !s.error),
      (s) => [s.framework, s.kind, s.count, s.cache].join('/'),
    ),
  )) {
    const { framework, kind, count, cache } = group[0]
    for (const row of group) {
      assert.equal(row.html, count)
      assert.equal(row.js, 0)
      assert.deepEqual(row.builds, ['client', 'ssr'])
    }
    console.log(
      '|' +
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
          group.length,
          stats(group.map((s) => s.ms)),
          stats(
            group.map((s) => s.peakTreeKiB),
            1024,
          ),
          stats(
            group.map((s) => s.bytes),
            1024,
          ),
        ].join('|') +
        '|',
    )
  }
  console.log('')
}
