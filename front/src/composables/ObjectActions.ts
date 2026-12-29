import type { ComputedRef } from 'vue'
import type { ObjectPatch, ObjectSize, SceneObjects } from '@/domain/scene'
import type { SceneModel, SceneObject } from '@/types'

/** Where a new model goes. Others closer than `near` push it `step` along X (mm). */
export interface ObjectSpot {
  at: Pick<SceneObject, 'x_mm' | 'y_mm' | 'z_mm'>
  near: number
  step: number
  /** Pushed also by the ones above and below. */
  flat?: boolean
}

export interface ObjectActionsOptions {
  objects: ComputedRef<SceneObjects>
  selected: ComputedRef<SceneObject | undefined>
  select: (uid: string | null) => void
  spot: () => ObjectSpot
  /** Height (mm) of what the object can stand on where it is. */
  surfaceFor: (uid: string, on: 'below' | 'top') => number
}

/** What an editor does with the imported 3D models of its draft, only for looks: a new one, or the selected one. */
export class ObjectActions {
  private readonly options: ObjectActionsOptions

  constructor(options: ObjectActionsOptions) {
    this.options = options
  }

  update(patch: ObjectPatch): void {
    const { objects, selected } = this.options
    if (selected.value)
      objects.value.update(selected.value.uid, patch)
  }

  resize(key: ObjectSize, size: number): void {
    const { objects, selected } = this.options
    if (selected.value)
      objects.value.resize(selected.value.uid, key, size)
  }

  insert(model: SceneModel): void {
    const objects = this.options.objects.value
    const { at, near, step, flat } = this.options.spot()
    while (objects.items.some(o => Math.hypot(o.x_mm - at.x_mm, flat ? 0 : o.y_mm - at.y_mm, o.z_mm - at.z_mm) < near))
      at.x_mm += step

    this.options.select(objects.add(model, at).uid)
  }

  duplicate(): void {
    const { objects, selected, select } = this.options
    const copy = selected.value && objects.value.duplicate(selected.value.uid)
    if (copy)
      select(copy.uid)
  }

  remove(): void {
    const { objects, selected, select } = this.options
    if (!selected.value)
      return
    objects.value.remove(selected.value.uid)
    select(null)
  }

  turn(): void {
    this.update({ rotation_deg: (this.options.selected.value?.rotation_deg ?? 0) + 90 })
  }

  /** Down to whatever is below it, or up on everything there. */
  rest(on: 'below' | 'top'): void {
    const object = this.options.selected.value
    if (object)
      this.update({ y_mm: this.options.surfaceFor(object.uid, on) })
  }
}
