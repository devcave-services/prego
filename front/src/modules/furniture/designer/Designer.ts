import type { ComputedRef, InjectionKey, Ref } from 'vue'
import type { FurnitureMotion } from './useFurnitureMotion'
import type { DesignSubject } from './DesignSubject'
import type { BuiltModule, FurnitureInput, PartTemplateEntry, SceneModel } from '@/types'
import { computed, inject, nextTick, provide, ref, shallowRef } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { toast } from 'vue-sonner'
import { DocumentEditor } from '@/composables/DocumentEditor'
import { FurnitureDocument, normalizeFurniture } from '@/domain/furniture'
import { SceneObjects } from '@/domain/scene'
import { useMaterialsStore } from '@/stores'
import { CatalogActions } from './CatalogActions'
import { DesignAnalysis } from './DesignAnalysis'
import { DesignerView } from './DesignerView'
import { DesignSelection } from './DesignSelection'
import { ModelActions } from './ModelActions'
import { PaletteActions } from './PaletteActions'
import { PartActions } from './PartActions'
import { useFurnitureMotion } from './useFurnitureMotion'

/** A right-click menu. */
export interface MenuHandle {
  show: (x: number, y: number) => void
}

/**
 * One session of the full-screen designer, on a furniture or on a module: the
 * draft being edited and everything the panels around it work with. The page
 * creates it in its setup and the panels get it from `useDesigner()`.
 */
export class Designer {
  readonly subject: DesignSubject
  readonly editor: DocumentEditor<FurnitureInput>
  readonly draft: Ref<FurnitureInput>
  readonly doc: ComputedRef<FurnitureDocument>
  readonly objects: ComputedRef<SceneObjects>
  readonly view: DesignerView
  readonly analysis: DesignAnalysis
  readonly selection: DesignSelection
  readonly motion: FurnitureMotion
  readonly parts: PartActions
  readonly models: ModelActions
  readonly palette: PaletteActions
  readonly catalog: CatalogActions
  readonly partMenu = shallowRef<MenuHandle | null>(null)
  readonly objectMenu = shallowRef<MenuHandle | null>(null)
  /** The joint in the dialog that sets its fastening. */
  readonly editedJointKey = ref<string | null>(null)

  private readonly router = useRouter()
  private saved: Awaited<ReturnType<DesignSubject['save']>> | null = null
  private beforeGesture = ''

  constructor(source: FurnitureInput, subject: DesignSubject) {
    this.subject = subject
    this.editor = new DocumentEditor(source, {
      isNew: subject.isNew,
      persist: async (draft) => {
        this.saved = await subject.save(draft)
      },
    })
    this.draft = this.editor.draft
    this.doc = computed(() => new FurnitureDocument(this.draft.value))
    this.objects = computed(() => new SceneObjects(this.draft.value.decorations))
    this.view = new DesignerView(!subject.isModule && useRoute().query.assistente === '1')
    this.analysis = new DesignAnalysis(this.draft)
    this.selection = new DesignSelection(this.doc, this.objects, this.analysis, this.view)
    this.motion = useFurnitureMotion(this.draft, this.analysis.mechanisms, computed(() => useMaterialsStore().byId))
    this.parts = new PartActions(this.doc, this.selection)
    this.models = new ModelActions(this.objects, this.selection, this.analysis, this.view)
    this.palette = new PaletteActions(this.doc, this.selection)
    this.catalog = new CatalogActions(this.doc, this.selection, this.analysis, this.palette)
  }

  async save(): Promise<void> {
    // Saving a shared module makes a version of the tenant's own, which nobody wants without having changed it...
    if (!this.editor.dirty.value)
      return
    if (!this.draft.value.name.trim()) {
      toast.error(`Dê um nome ao ${this.subject.noun} antes de salvar.`)
      return
    }
    if (!await this.editor.save() || !this.saved)
      return

    const { message, description, path } = this.saved
    toast.success(message, { description })
    if (path) {
      this.editor.allowLeaving()
      void this.router.replace({ path, query: this.view.assistantOpen.value ? { assistente: '1' } : {} })
    }
  }

  discard(): void {
    if (this.editor.isNew.value) {
      this.editor.allowLeaving()
      void this.router.push(this.subject.list.path)
      return
    }

    this.editor.discard()
    this.selection.select(null)
  }

  /** Another version of the whole draft (from the assistant), keeping the selection when the parts survive. */
  replaceDraft(furniture: FurnitureInput): void {
    this.draft.value = normalizeFurniture({ ...this.draft.value, ...furniture })
    this.selection.parts.set(this.selection.uids.filter(uid => this.doc.value.part(uid)))
  }

  /** A whole drag in the 3D view is one undo step, even with pauses in the middle. */
  gesture(active: boolean): void {
    const { history } = this.editor
    const now = JSON.stringify([this.draft.value.parts, this.draft.value.decorations])
    if (active) {
      this.beforeGesture = now
      history.pause()
    }
    else {
      history.resume(now !== this.beforeGesture)
    }
  }

  /** Acts on the whole selection when the part is in it, else on that part; on empty space, on the furniture. */
  openPartMenu(uid: string | null, x: number, y: number): void {
    if (!uid || !this.selection.parts.has(uid))
      this.selection.select(uid)
    void nextTick(() => this.partMenu.value?.show(x, y))
  }

  openObjectMenu(uid: string, x: number, y: number): void {
    this.selection.selectObject(uid)
    void nextTick(() => this.objectMenu.value?.show(x, y))
  }

  editJoint(key: string): void {
    this.selection.jointId.value = key
    this.editedJointKey.value = key
  }

  addPiece(piece: PartTemplateEntry): void {
    this.backToEditing()
    void this.palette.addPiece(piece)
  }

  addModule(module: BuiltModule): void {
    this.backToEditing()
    void this.palette.addModule(module).then(() => nextTick(() => this.view.frame()))
  }

  insertModel(model: SceneModel): void {
    this.backToEditing()
    this.models.insert(model)
  }

  /** Out of the test and the fastening modes, where new parts couldn't be moved. */
  private backToEditing(): void {
    this.motion.active.value = false
    if (this.view.gizmo.value === 'fasten')
      this.view.gizmo.value = 'move'
  }

  startFastening(): void {
    this.motion.active.value = false
    this.view.gizmo.value = 'fasten'
  }

  /** Switches to the test mode with this door or drawer chosen. */
  test(mechanismUid: string): void {
    this.motion.active.value = true
    this.motion.focus.value = mechanismUid
  }
}

const KEY: InjectionKey<Designer> = Symbol('designer')

export function provideDesigner(designer: Designer): Designer {
  provide(KEY, designer)

  return designer
}

/** The session the panel is part of. */
export function useDesigner(): Designer {
  const designer = inject(KEY)
  if (!designer)
    throw new Error('useDesigner() only works inside the furniture designer.')

  return designer
}
