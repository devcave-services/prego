import type { Placement } from '@/types'
import { computed, shallowRef } from 'vue'

/** The copied furniture of a plan. It outlives the editor, so it can be pasted in another plan. */
const copied = shallowRef<Placement | null>(null)

export const placementClipboard = {
  copy: (placement: Placement) => { copied.value = { ...placement } },
  get: () => copied.value,
  filled: computed(() => copied.value !== null),
}
