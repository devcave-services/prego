import type { ComputedRef, Ref } from 'vue'
import type { Analysis, FastenerMarker, ResolvedMechanism } from '@/engine'
import type { Estimate } from '@/lib/estimate'
import type { FurnitureInput } from '@/types'
import { computed } from 'vue'
import { analyzeFurniture, FixingDesigner } from '@/engine'
import { estimateFurniture } from '@/lib/estimate'
import { boundingBox } from '@/lib/parts'
import { useMaterialsStore, useSettingsStore } from '@/stores'

type ProblemLevel = 'warning' | 'error'

/** The API takes this much from the assistant's context. */
const MOST_ISSUES = 60
const LONGEST_ISSUE = 400

/** What the engine and the estimate say about the draft, worked out again as it changes. */
export class DesignAnalysis {
  readonly report: ComputedRef<Analysis>
  readonly estimate: ComputedRef<Estimate>
  /** Worst problem per part, from both. */
  readonly levels: ComputedRef<Map<string, ProblemLevel>>
  readonly problems: ComputedRef<{ errors: number, warnings: number }>
  /** What they complain about, for the assistant to fix. */
  readonly issues: ComputedRef<string[]>
  readonly mechanisms: ComputedRef<ResolvedMechanism[]>
  readonly markers: ComputedRef<FastenerMarker[]>
  readonly fixingDesigner: ComputedRef<FixingDesigner>
  readonly names: ComputedRef<Map<string, string>>
  readonly bounds: ComputedRef<ReturnType<typeof boundingBox>>

  constructor(draft: Ref<FurnitureInput>) {
    const materials = useMaterialsStore()
    const settings = useSettingsStore()

    this.report = computed(() => analyzeFurniture(draft.value, materials.byId, settings.analysis))
    this.estimate = computed(() => estimateFurniture(draft.value, materials.items, settings.settings))
    this.levels = computed(() => this.worstLevels())
    this.problems = computed(() => {
      const all = [...this.report.value.checks, ...this.estimate.value.alerts].map(problem => problem.level)
      return { errors: all.filter(l => l === 'error').length, warnings: all.filter(l => l === 'warning').length }
    })
    this.issues = computed(() => [
      ...this.report.value.checks.filter(c => c.level !== 'info').map(c => `${c.title}: ${c.message}`),
      ...this.estimate.value.alerts.filter(a => a.level !== 'info').map(a => a.message),
    ].map(text => text.slice(0, LONGEST_ISSUE)).slice(0, MOST_ISSUES))
    this.mechanisms = computed(() => this.report.value.mechanisms)
    this.markers = computed(() => {
      const inJoints = this.report.value.joints.flatMap(j => j.markers)
      // The ones that hold nothing belong to no joint, but they're still there...
      return [...inJoints, ...this.report.value.fixings.map(f => f.marker).filter(m => !inJoints.includes(m))]
    })
    this.fixingDesigner = computed(() => FixingDesigner.for(draft.value, materials.byId, settings.analysis))
    this.names = computed(() => new Map(draft.value.parts.map(p => [p.uid, p.name])))
    this.bounds = computed(() => boundingBox(draft.value.parts))
  }

  private worstLevels(): Map<string, ProblemLevel> {
    const levels = new Map<string, ProblemLevel>(this.report.value.partLevels)
    for (const alert of this.estimate.value.alerts) {
      if (alert.part_uid && alert.level !== 'info' && levels.get(alert.part_uid) !== 'error')
        levels.set(alert.part_uid, alert.level)
    }

    return levels
  }
}
