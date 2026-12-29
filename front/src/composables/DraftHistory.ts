import type { UseManualRefHistoryReturn } from '@vueuse/core'
import type { ComputedRef, Ref } from 'vue'
import { useManualRefHistory, watchDebounced } from '@vueuse/core'

const MOST_STEPS = 100
/** Changes closer together than this are one step, like the letters of a name (ms). */
const PAUSE_MS = 350

/**
 * Undo and redo of a draft. Undoing takes in what has just changed, without
 * waiting for the pause, or it would skip a step and lose the change.
 */
export class DraftHistory<T> {
  readonly canUndo: ComputedRef<boolean>
  readonly canRedo: ComputedRef<boolean>

  private readonly draft: Ref<T>
  private readonly steps: UseManualRefHistoryReturn<T, string>
  private paused = false

  constructor(draft: Ref<T>) {
    this.draft = draft
    this.steps = useManualRefHistory<T, string>(draft, { capacity: MOST_STEPS, dump: value => JSON.stringify(value), parse: text => JSON.parse(text) })
    this.canUndo = this.steps.canUndo
    this.canRedo = this.steps.canRedo
    watchDebounced(draft, () => this.note(), { deep: true, debounce: PAUSE_MS })
  }

  undo(): void {
    this.note()
    this.steps.undo()
  }

  redo(): void {
    this.note()
    this.steps.redo()
  }

  /** Everything that changes until `resume()` is one step. */
  pause(): void {
    this.note()
    this.paused = true
  }

  resume(): void {
    this.paused = false
    this.note()
  }

  private note(): void {
    if (!this.paused && JSON.stringify(this.draft.value) !== this.steps.last.value.snapshot)
      this.steps.commit()
  }
}
