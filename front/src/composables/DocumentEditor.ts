import type { UseRefHistoryReturn } from '@vueuse/core'
import type { ComputedRef, Ref } from 'vue'
import type { SaveState } from '@/components/editor/EditorHeader.vue'
import { useDebouncedRefHistory } from '@vueuse/core'
import { computed, ref } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'
import { toast } from 'vue-sonner'
import { ApiError } from '@/api'
import { clone } from '@/stores'

export interface DocumentEditorOptions<T> {
  /** Not in the API yet: always "dirty" until the first save. */
  isNew: boolean
  /** Sends the document to the API. */
  persist: (document: T) => Promise<unknown>
  /** What is compared to tell whether the document changed (defaults to the whole draft). */
  snapshot?: (document: T) => unknown
}

/**
 * The editing session of one document (a furniture, a house): a deep-copied
 * draft with undo/redo, a baseline to tell whether it changed, saving through
 * the API with error toasts, and a guard against leaving with unsaved changes.
 *
 * Create it inside a component's setup (it registers the route-leave guard).
 */
export class DocumentEditor<T> {
  readonly draft: Ref<T>
  readonly saving = ref(false)
  readonly isNew: Ref<boolean>
  readonly dirty: ComputedRef<boolean>
  readonly state: ComputedRef<SaveState>
  readonly history: UseRefHistoryReturn<T, T>

  private readonly baseline: Ref<string>
  private readonly options: DocumentEditorOptions<T>
  private leaving = false
  private saved: T

  constructor(initial: T, options: DocumentEditorOptions<T>) {
    this.options = options
    this.isNew = ref(options.isNew)
    this.draft = ref(clone(initial)) as Ref<T>
    this.saved = clone(initial)
    this.baseline = ref(this.fingerprint())
    this.dirty = computed(() => this.isNew.value || this.fingerprint() !== this.baseline.value)
    this.state = computed(() => this.saving.value ? 'saving' : this.isNew.value ? 'new' : this.dirty.value ? 'dirty' : 'saved')
    this.history = useDebouncedRefHistory<T, T>(this.draft, { deep: true, debounce: 350, capacity: 100, clone: value => clone(value) })

    onBeforeRouteLeave(() => {
      if (this.leaving || !this.dirty.value)
        return true

      return window.confirm('Existem alterações não salvas. Deseja sair mesmo assim?')
    })
  }

  /** Saves the draft; on failure shows the API's message and returns false. */
  async save(): Promise<boolean> {
    if (this.saving.value)
      return false

    const sent = clone(this.draft.value)
    const fingerprint = this.fingerprint()
    this.saving.value = true
    try {
      await this.options.persist(clone(sent))
      this.isNew.value = false
      this.baseline.value = fingerprint
      this.saved = sent

      return true
    }
    catch (error) {
      toast.error('Não foi possível salvar.', { description: ApiError.from(error).describe() })

      return false
    }
    finally {
      this.saving.value = false
    }
  }

  /** Goes back to the last saved version. */
  discard(): void {
    this.draft.value = clone(this.saved)
  }

  /** Lets the next navigation happen without the unsaved-changes prompt. */
  allowLeaving(): void {
    this.leaving = true
  }

  private fingerprint(): string {
    const value = this.draft.value
    return JSON.stringify(this.options.snapshot ? this.options.snapshot(value) : value)
  }
}
