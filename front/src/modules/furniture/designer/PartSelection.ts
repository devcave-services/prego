import type { ComputedRef, Ref } from 'vue'
import type { FurniturePart } from '@/types'
import { computed, ref } from 'vue'

/**
 * Which parts are selected in the designer. The last one picked is the primary
 * part, the one the inspector shows when it's alone.
 */
export class PartSelection {
  readonly uids: Ref<string[]> = ref([])
  readonly parts: ComputedRef<FurniturePart[]>
  /** The part being inspected; null with none or several selected. */
  readonly single: ComputedRef<string | null>

  constructor(all: () => FurniturePart[]) {
    // Parts removed by an undo or by the assistant drop out on their own...
    this.parts = computed(() => all().filter(p => this.uids.value.includes(p.uid)))
    this.single = computed(() => (this.parts.value.length === 1 ? this.parts.value[0]!.uid : null))
  }

  has(uid: string): boolean {
    return this.uids.value.includes(uid)
  }

  set(uids: string[]): void {
    this.uids.value = [...new Set(uids)]
  }

  clear(): void {
    this.uids.value = []
  }

  /** Ctrl or Shift + click: adds the part, or takes it out. */
  toggle(uid: string): void {
    this.set(this.has(uid) ? this.uids.value.filter(u => u !== uid) : [...this.uids.value, uid])
  }
}
