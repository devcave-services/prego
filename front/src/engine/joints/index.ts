import type { FastenerLine } from '../types'

export { FastenerPicker } from './FastenerPicker'
export { JointDesigner } from './JointDesigner'
export { at, joint, JointSite, THIN_PANEL_MM } from './JointSite'
export { JointStrategy, STRATEGIES } from './strategies'

export function addLines(target: Map<string, FastenerLine>, lines: FastenerLine[]) {
  for (const l of lines) {
    const key = `${l.kind}|${l.spec}`
    const existing = target.get(key)
    if (existing)
      existing.quantity += l.quantity
    else
      target.set(key, { ...l })
  }
}
