import type { Ref } from 'vue'
import { useStorage } from '@vueuse/core'
import { computed, ref, shallowRef } from 'vue'

type Side = 'left' | 'right'

/** What the rest of an editor asks of its side panels. */
export interface LayoutHandle {
  toggle: (side: Side) => void
  reveal: (side: Side) => void
  isOpen: (side: Side) => boolean
}

/** A right-click menu. */
export interface MenuHandle {
  show: (x: number, y: number) => void
}

/** What a full-screen editor shows around its 3D view: the inspector's tab, the side panels and one dialog at a time. */
export class EditorView<Tab extends string, Dialog extends string> {
  readonly inspectorTab: Ref<Tab>
  readonly layout = shallowRef<LayoutHandle | null>(null)
  /** Whether the 3D view paints what has a problem red or amber. Remembered, and the header still counts them without it. */
  readonly problems = useStorage('designeron:problems', true)

  private readonly dialog = shallowRef<Dialog | null>(null)

  constructor(tab: Tab) {
    this.inspectorTab = ref(tab) as Ref<Tab>
  }

  /** Shows a tab of the inspector, bringing the panel back if it's hidden. */
  inspect(tab: Tab): void {
    this.inspectorTab.value = tab
    this.layout.value?.reveal('right')
  }

  open(dialog: Dialog): void {
    this.dialog.value = dialog
  }

  /** For the `v-model:open` of a dialog. */
  dialogState(dialog: Dialog) {
    return computed({
      get: () => this.dialog.value === dialog,
      set: (open) => {
        if (open || this.dialog.value === dialog)
          this.dialog.value = open ? dialog : null
      },
    })
  }
}
