import type { ComputedRef, Ref } from 'vue'
import { computed, ref } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'
import { toast } from 'vue-sonner'
import { clone } from '@/stores'
import { DraftHistory } from './DraftHistory'
import { useAttempt } from './useAttempt'

export type SaveState = 'new' | 'dirty' | 'saving' | 'saved'

export interface DocumentEditorOptions<T> {
  /** Not in the API yet: always "dirty" until the first save. */
  isNew: boolean
  /** Sends the document to the API. */
  persist: (document: T) => Promise<unknown>
  /** What it says when asked to save without a name. */
  unnamed: string
}

/**
 * The editing session of one document (a furniture, a house): a deep-copied
 * draft with undo/redo, a baseline to tell whether it changed, saving through
 * the API with error toasts, and a guard against leaving with unsaved changes.
 *
 * Create it inside a component's setup (it registers the route-leave guard).
 */
export class DocumentEditor<T extends { name: string }> {
  readonly draft: Ref<T>

  private readonly request = useAttempt()
  readonly saving = this.request.busy
  readonly isNew: Ref<boolean>
  readonly dirty: ComputedRef<boolean>
  readonly state: ComputedRef<SaveState>
  readonly history: DraftHistory<T>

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
    this.history = new DraftHistory(this.draft)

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
    if (!this.draft.value.name.trim()) {
      toast.error(this.options.unnamed)
      return false
    }

    const sent = clone(this.draft.value)
    const fingerprint = this.fingerprint()

    return this.request.attempt('Não foi possível salvar.', async () => {
      await this.options.persist(clone(sent))
      this.isNew.value = false
      this.baseline.value = fingerprint
      this.saved = sent
    })
  }

  /** Goes back to the last saved version. */
  discard(): void {
    this.draft.value = clone(this.saved)
  }

  /** A drag in the 3D view began or ended: everything between is one undo step, even with pauses in the middle. */
  gesture(active: boolean): void {
    if (active)
      this.history.pause()
    else
      this.history.resume()
  }

  /** Lets the next navigation happen without the unsaved-changes prompt. */
  allowLeaving(): void {
    this.leaving = true
  }

  private fingerprint(): string {
    return JSON.stringify(this.draft.value)
  }
}
