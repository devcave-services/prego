import type { Ref } from 'vue'
import { useStorage } from '@vueuse/core'
import { ref, shallowRef } from 'vue'
import { EditorView } from '@/composables/EditorView'

export type InspectorTab = 'part' | 'details' | 'fastening' | 'analysis' | 'estimate'
export type SidebarTab = 'pieces' | 'modules' | 'list'
export type DesignerDialog = 'production' | 'render' | 'models'
export type CameraView = '3d' | 'front' | 'side' | 'top'
/** What the pointer does: move the selected parts, turn them (quarter turns), stretch one face, or put fasteners on parts. */
export type DesignerGizmo = 'move' | 'rotate' | 'resize' | 'fasten'

/** What the rest of the designer asks of the 3D view. */
export interface ViewportHandle {
  setView: (view?: CameraView) => void
  surfaceFor: (uid: string, on: 'below' | 'top') => number
}

/** What the designer shows, with the options of its 3D view. */
export class DesignerView extends EditorView<InspectorTab, DesignerDialog> {
  /** Remembered, so saving a new furniture (which reopens it) doesn't switch it back. */
  readonly sidebarTab = useStorage<SidebarTab>('designeron:left-tab', 'pieces')
  readonly gizmo = ref<DesignerGizmo>('move')
  readonly fasteners = ref(true)
  readonly dimensions = ref(true)
  readonly xray = ref(false)
  readonly magnet = ref(true)
  /** The design assistant floats over the 3D view while it's open. */
  readonly assistantOpen: Ref<boolean>
  readonly viewport = shallowRef<ViewportHandle | null>(null)

  constructor(assistantOpen: boolean) {
    super('part')
    this.assistantOpen = ref(assistantOpen)
  }

  /** From the tabs about the whole furniture to the one about what was just picked. */
  showSelection(): void {
    if (this.inspectorTab.value === 'details' || this.inspectorTab.value === 'estimate')
      this.inspectorTab.value = 'part'
  }

  frame(): void {
    this.viewport.value?.setView()
  }
}
