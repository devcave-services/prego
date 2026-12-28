import type { Ref } from 'vue'
import type { DesignAnalysis } from './DesignAnalysis'
import type { DesignerView } from './DesignerView'
import type { DesignSelection } from './DesignSelection'
import type { SceneObjects } from '@/domain/scene'
import type { SceneModel } from '@/types'

const CLOSE_MM = 50
const BESIDE_MM = 150

/** The imported 3D models on the furniture, only for looks. */
export class ModelActions {
  private readonly objects: Ref<SceneObjects>
  private readonly selection: DesignSelection
  private readonly analysis: DesignAnalysis
  private readonly view: DesignerView

  constructor(objects: Ref<SceneObjects>, selection: DesignSelection, analysis: DesignAnalysis, view: DesignerView) {
    this.objects = objects
    this.selection = selection
    this.analysis = analysis
    this.view = view
  }

  /** On top of the selected part, or of the furniture; beside whatever already stands there. */
  insert(model: SceneModel): void {
    const part = this.selection.part.value
    const { width_mm, height_mm, depth_mm } = part ?? this.analysis.bounds.value
    const at = {
      x_mm: Math.round((part?.x_mm ?? 0) + width_mm / 2),
      y_mm: Math.round((part?.y_mm ?? 0) + height_mm),
      z_mm: Math.round((part?.z_mm ?? 0) + depth_mm / 2),
    }
    while (this.objects.value.items.some(o => Math.hypot(o.x_mm - at.x_mm, o.y_mm - at.y_mm, o.z_mm - at.z_mm) < CLOSE_MM))
      at.x_mm += BESIDE_MM

    this.selection.selectObject(this.objects.value.add(model, at).uid)
  }

  duplicate(): void {
    const { object } = this.selection
    const copy = object.value && this.objects.value.duplicate(object.value.uid)
    if (copy)
      this.selection.selectObject(copy.uid)
  }

  remove(): void {
    const { object, objectUid } = this.selection
    if (object.value)
      this.objects.value.remove(object.value.uid)
    objectUid.value = null
  }

  turn(): void {
    const object = this.selection.object.value
    if (object)
      this.objects.value.update(object.uid, { rotation_deg: object.rotation_deg + 90 })
  }

  /** Down to whatever is below it, or up on the furniture. */
  rest(on: 'below' | 'top'): void {
    const object = this.selection.object.value
    if (object)
      this.objects.value.update(object.uid, { y_mm: this.view.viewport.value?.surfaceFor(object.uid, on) ?? 0 })
  }
}
