import { blogDelta, median, scripts, paint, sizes, packageSize, dependencyCount } from '../content/results'
import { repo, npm, version, type Locale } from '../site'
const frameworks = ['react', 'vue']
const source = repo + '/blob/v1.0.0/docs/'
const time = (ms: number) => (ms >= 1000 ? (ms / 1000).toFixed(2) + ' s' : ms.toFixed(1) + ' ms')
export function Benchmarks({ zh }: Locale) {
  const labels = ['React', 'Vue']
  const copy = (a: string, b: string) => (zh ? b : a)
  const comparisons = [
    [copy('Static blog · extra SPA JS', '添加静态博客 · SPA 首屏增量'), ...blogDelta],
    [
      copy('Hydrated calculator · extra SPA JS', '添加水合计算器 · SPA 首屏增量'),
      ...scripts.map((s) => s.spaDelta),
    ],
    [
      copy('Calculator · extra JS vs hand-written hydration', '计算器 · 相对手写水合的增量'),
      ...scripts.map((s) => s.calcDelta),
    ],
    [copy('Inline props · uncompressed', '内嵌 props · 未压缩'), ...scripts.map((s) => s.jsonBytes)],
  ]
  return (
    <div className="bench">
      <section>
        <h2>{copy('What changes for the SPA?', '原应用多加载了多少 JS？')}</h2>
        <p>
          {copy(
            'Adding a static blog added no JavaScript to either dashboard. The article itself requested no scripts. Only the calculator hydrates.',
            '在两套示例里，添加静态博客后控制台的首屏 JS 增量都为零。文章页没有请求脚本，只有计算器需要水合。',
          )}
        </p>
        <div className="table">
          <table>
            <thead>
              <tr>
                <th>{zh ? '对照场景' : 'Scenario'}</th>
                <th>React</th>
                <th>Vue</th>
              </tr>
            </thead>
            <tbody>
              {comparisons.map(([label, ...values]) => (
                <tr key={label}>
                  <td>{label}</td>
                  {values.map((n, i) => (
                    <td key={i}>
                      {n ? '＋' : ''}
                      {n} B
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <small>
          {copy(
            'Isolated consumer tests. External scripts compressed individually with gzip. Props are separate.',
            '来自隔离安装测试。外部脚本按文件计算 gzip 体积，内嵌数据单独列出。',
          )}
        </small>
      </section>
      <section>
        <h2>{copy('Cold build time', '冷构建耗时')}</h2>
        <p>
          {copy(
            'One dynamic template, about 4 KiB of unique text per URL. Every run checks every HTML document and verifies zero executable JS files.',
            '单个动态模板，每个 URL 约 4 KiB 正文。每次构建逐页检查 HTML 并验证可执行 JS 文件数为零。',
          )}
        </p>
        <div className="graph">
          <div className="legend">
            <span>React</span>
            <span>Vue</span>
          </div>
          {sizes.map((n) => (
            <div className="group" key={n}>
              <b>
                {n.toLocaleString('en-US')} {zh ? '页' : 'pages'}
              </b>
              <div>
                {frameworks.map((fw, i) => {
                  const v = median(fw, n)
                  return (
                    <div className="bar" key={fw} aria-label={labels[i]}>
                      <div>
                        <i style={{ width: v / 135 + '%' }} />
                      </div>
                      <strong>{time(v)}</strong>
                    </div>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
        <small>
          {copy(
            'Same scale across all bars. Median of five runs, first full test matrix.',
            '所有条形使用同一比例尺，展示完整首轮各五次测量的中位数。',
          )}
        </small>
        <p>
          {copy(
            'The Vue 1,000-page run exceeded the 15% review threshold. Its median was ',
            'Vue 千页构建首轮超过 15% 复测线。初测中位数为 ',
          )}
          {time(median('vue', 1000))}
          {copy('. Five isolated reruns measured ', '。单独复测五次后为 ')}
          {time(median('vue', 1000, 'dynamic', true))}
          {copy('. Both sets are in the raw results.', '。原始结果保留了两组样本。')}
        </p>
        <details>
          <summary>{copy('Compare one component per page', '对比每页一个独立组件')}</summary>
          <div className="table">
            <table>
              <thead>
                <tr>
                  <th>{zh ? '页面数' : 'Pages'}</th>
                  <th>React</th>
                  <th>Vue</th>
                </tr>
              </thead>
              <tbody>
                {sizes.map((n) => (
                  <tr key={n}>
                    <td>{n}</td>
                    {frameworks.map((fw) => (
                      <td key={fw}>{time(median(fw, n, 'individual'))}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </section>
      <section>
        <h2>{copy('First paint vs hand-written HTML', '首屏渲染与手写 HTML 对照')}</h2>
        <p>
          {copy(
            'The same 4,419-byte article, with a stylesheet and no scripts. Five cold visits per variant in Chromium.',
            '同一篇 4,419 B 的文章，只加载样式表，不加载脚本。每种页面在 Chromium 下冷启动五次。',
          )}
        </p>
        <div className="table">
          <table>
            <thead>
              <tr>
                <th>{zh ? '中位数' : 'Median'}</th>
                <th>{zh ? '手写 HTML' : 'Hand-written'}</th>
                <th>SidePages</th>
              </tr>
            </thead>
            <tbody>
              {paint.map((p, i) => (
                <tr key={i}>
                  <td>{labels[i]} · FCP / LCP</td>
                  <td>{p.manualTimes.join(' / ')} ms</td>
                  <td>{p.articleTimes.join(' / ')} ms</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <small>
          {copy(
            '4 Mbps down, 1 Mbps up, 80 ms latency, 4× CPU slowdown. CLS was 0 throughout.',
            '下行 4 Mbps、上行 1 Mbps、延迟 80 ms、CPU 降速四倍。所有样本的 CLS 均为 0。',
          )}
        </small>
      </section>
      <section className="method">
        <h2>{zh ? '复现方法' : 'Reproduce the results'}</h2>
        <p>
          {copy(
            'SidePages 1.0.0 release fixtures on macOS arm64. Apple M5 Pro, 64 GiB RAM, Node 22.22.2, Vite 8.4.4, React 19.3.1 and Vue 3.5.48. These are local sample measurements. Results vary with hardware, content and workload.',
            'SidePages 1.0.0 发布验收样例。macOS arm64，Apple M5 Pro，64 GiB 内存，Node 22.22.2、Vite 8.4.4、React 19.3.1 和 Vue 3.5.48。数据为本地样例实测，其他机器、内容和负载下结果会有差异。',
          )}
        </p>
        <pre>
          <code>
            {
              'npm ci\nnpm run bench -- 10,100,1000,10000 5\nnpm run bench -- 1000 5 vue dynamic\nnpm run test:browser\nnpm run test:paint'
            }
          </code>
        </pre>
        <p>
          {copy(
            'Run from the v1.0.0 checkout with matching Chromium.',
            '在 v1.0.0 仓库根目录运行，浏览器测试需匹配的 Chromium。',
          )}{' '}
          <a href={source + 'benchmark-1.0-final.zh-CN.md'}>{zh ? '原始样本' : 'Raw samples'}</a> ·{' '}
          <a href={source + 'validation-1.0-final.zh-CN.md'}>{zh ? '验收报告' : 'Test report (中文)'}</a>
        </p>
        <p>
          <a href={npm}>sidepages@{version}</a> · {packageSize} KiB {zh ? '压缩包' : 'tarball'} ·{' '}
          {dependencyCount} {zh ? '个直接生产依赖' : 'direct production dependency'}
        </p>
      </section>
    </div>
  )
}
