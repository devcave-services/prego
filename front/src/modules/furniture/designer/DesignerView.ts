import type { Ref } from 'vue'
import { useStorage } from '@vueuse/core'
import { computed, ref, shallowRef } from 'vue'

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

/** What the rest of the designer asks of the side panels. */
export interface LayoutHandle {
  toggle: (side: 'left' | 'right') => void
  reveal: (side: 'left' | 'right') => void
  isOpen: (side: 'left' | 'right') => boolean
}

/** What the designer shows: tabs, dialogs and the options of the 3D view. */
export class DesignerView {
  readonly inspectorTab = ref<InspectorTab>('part')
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
  readonly layout = shallowRef<LayoutHandle | null>(null)

  private readonly dialog = ref<DesignerDialog | null>(null)

  constructor(assistantOpen: boolean) {
    this.assistantOpen = ref(assistantOpen)
  }

  /** Shows a tab of the inspector, bringing the panel back if it's hidden. */
  inspect(tab: InspectorTab): void {
    this.inspectorTab.value = tab
    this.layout.value?.reveal('right')
  }

  /** From the tabs about the whole furniture to the one about what was just picked. */
  showSelection(): void {
    if (this.inspectorTab.value === 'details' || this.inspectorTab.value === 'estimate')
      this.inspectorTab.value = 'part'
  }

  open(dialog: DesignerDialog): void {
    this.dialog.value = dialog
  }

  /** For the `v-model:open` of a dialog. */
  dialogState(dialog: DesignerDialog) {
    return computed({
      get: () => this.dialog.value === dialog,
      set: (open) => {
        if (open || this.dialog.value === dialog)
          this.dialog.value = open ? dialog : null
      },
    })
  }

  frame(): void {
    this.viewport.value?.setView()
  }
}
