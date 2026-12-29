import type { BuildTool, WallHeight } from '../buildTools'
import type { LightKind } from '@/types'
import type { ViewMode } from '@/three/useThreeViewport'
import { ref, shallowRef } from 'vue'
import { EditorView } from '@/composables/EditorView'

export type InspectorTab = 'selection' | 'analysis' | 'summary'
export type SidebarTab = 'furniture' | 'models' | 'rooms'
export type HouseDialog = 'production' | 'render' | 'models'
/** `scale` is only for imported models: furniture has the size it was designed with. */
export type HouseGizmo = 'move' | 'rotate' | 'scale'

/** What the rest of the editor asks of the plan. */
export interface ViewportHandle {
  frame: () => void
  /** Gives up what is being drawn; false when nothing was. */
  cancelDrawing: () => boolean
  surfaceFor: (uid: string, on: 'below' | 'top') => number
}

/** What the house editor shows, with the options of the plan and its building tools. */
export class HouseView extends EditorView<InspectorTab, HouseDialog> {
  readonly sidebarTab = ref<SidebarTab>('furniture')
  readonly mode = ref<ViewMode>('3d')
  readonly gizmo = ref<HouseGizmo>('move')
  /** Whether dragging keeps furniture inside the rooms and snaps it to walls. */
  readonly magnet = ref(true)
  readonly fullWalls = ref(false)
  /** Night: daylight goes away and the lamps light the house. */
  readonly lit = ref(false)
  readonly tool = ref<BuildTool>('select')
  readonly wallHeight = ref<WallHeight>('full')
  readonly lightKind = ref<LightKind>('ceiling')
  readonly viewport = shallowRef<ViewportHandle | null>(null)

  constructor() {
    super('selection')
  }

  frame(): void {
    this.viewport.value?.frame()
  }
}
