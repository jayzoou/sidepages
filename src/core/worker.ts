import { parentPort, workerData } from 'node:worker_threads'
import { renderBatch, type Batch } from './batch.js'

const data: Batch = workerData
const adapter =
  data.runtime === 'react'
    ? (await import('../adapters/react.js')).react
    : (await import('../adapters/vue.js')).vue
const startupMs = performance.now() - workerData.started
parentPort!.postMessage({ startupMs, results: await renderBatch(data, adapter) })
