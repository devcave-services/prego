import type { ComputedRef, Ref } from 'vue'
import type { FloorPlan, HouseAnalysis } from '@/domain/house'
import type { Estimate } from '@/lib/estimate'
import type { Furniture, HouseInput } from '@/types'
import { computed } from 'vue'
import { HouseAnalyzer } from '@/domain/house'
import { estimateHouse } from '@/lib/estimate'
import { useFurnitureStore, useMaterialsStore, useSettingsStore } from '@/stores'

/** What the constraints and the estimate say about the plan, worked out again as it changes. */
export class HouseReport {
  readonly analysis: ComputedRef<HouseAnalysis>
  readonly furniture: ComputedRef<Furniture[]>
  /** Everything cut together. */
  readonly estimate: ComputedRef<Estimate>
  readonly totals: ComputedRef<{ area: number, doors: number, windows: number }>

  constructor(draft: Ref<HouseInput>, plan: Ref<FloorPlan>) {
    const catalog = useFurnitureStore()
    const materials = useMaterialsStore()
    const settings = useSettingsStore()
    const analyzer = new HouseAnalyzer()

    this.analysis = computed(() => analyzer.analyze(plan.value))
    this.furniture = computed(() => draft.value.placements.flatMap(p => catalog.find(p.furniture_id) ?? []))
    this.estimate = computed(() => estimateHouse(this.furniture.value, materials.items, settings.settings))
    this.totals = computed(() => {
      const { rooms } = draft.value
      const openings = rooms.flatMap(r => r.openings)
      const windows = openings.filter(o => o.kind === 'window').length

      return { area: rooms.reduce((sum, r) => sum + (r.width_mm * r.depth_mm) / 1_000_000, 0), doors: openings.length - windows, windows }
    })
  }
}
