import { channel } from 'node:diagnostics_channel'
const phases = channel('sidepages:build')
export function phase(name: string, start: number) {
  if (phases.hasSubscribers) phases.publish({ name, ms: performance.now() - start })
}
