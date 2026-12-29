import type { SceneModel, SceneObject } from '@/types'
import { uid } from '@/lib/format'
import { normalizeAngle } from '../house/geometry'
import { clamp, round } from '@/lib/numbers'
import { LIMITS } from '@/engine/rules'

/** What the API accepts for an object (mm). */
export const OBJECT_LIMITS = { minSize: 1, maxSize: 20000, maxHeight: LIMITS.object_max_elevation_mm } as const

const SIZES = ['width_mm', 'height_mm', 'depth_mm'] as const
export type ObjectSize = typeof SIZES[number]
export type ObjectPatch = Partial<Omit<SceneObject, 'uid' | 'model_id'>>
type Point = Pick<SceneObject, 'x_mm' | 'y_mm' | 'z_mm'>

/** The sizes multiplied by `factor`, or by the closest one that keeps all three within the limits. */
export function scaled<T extends Pick<SceneObject, ObjectSize>>(object: T, factor: number): Pick<SceneObject, ObjectSize> {
  const sizes = SIZES.map(key => object[key])
  const smallest = OBJECT_LIMITS.minSize / Math.min(...sizes)
  const biggest = OBJECT_LIMITS.maxSize / Math.max(...sizes)
  const allowed = clamp(factor, smallest, biggest)
  const [width_mm, height_mm, depth_mm] = sizes.map(size => round(size * allowed)) as [number, number, number]

  return { width_mm, height_mm, depth_mm }
}

/** The imported models standing in one draft (a house's `objects` or a furniture's `decorations`), changed in place. */
export class SceneObjects {
  readonly items: SceneObject[]

  constructor(items: SceneObject[]) {
    this.items = items
  }

  find(objectUid: string | null | undefined): SceneObject | undefined {
    return objectUid ? this.items.find(o => o.uid === objectUid) : undefined
  }

  add(model: Pick<SceneModel, 'id' | 'name' | ObjectSize>, at: Point): SceneObject {
    return this.push({ uid: uid(), model_id: model.id, name: model.name, ...at, rotation_deg: 0, width_mm: model.width_mm, height_mm: model.height_mm, depth_mm: model.depth_mm })
  }

  update(objectUid: string, patch: ObjectPatch): void {
    const object = this.find(objectUid)
    if (!object)
      return

    Object.assign(object, patch)
    object.rotation_deg = normalizeAngle(object.rotation_deg)
    object.y_mm = clamp(object.y_mm, 0, OBJECT_LIMITS.maxHeight)
  }

  /** Sets one size; the other two follow, so the model keeps its proportions. */
  resize(objectUid: string, key: ObjectSize, size: number): void {
    const object = this.find(objectUid)
    if (object && size > 0)
      Object.assign(object, scaled(object, size / object[key]))
  }

  /** A copy beside the original. */
  duplicate(objectUid: string): SceneObject | null {
    const source = this.find(objectUid)
    return source ? this.push({ ...source, uid: uid(), x_mm: Math.round(source.x_mm + source.width_mm + 50) }) : null
  }

  remove(objectUid: string): void {
    const index = this.items.findIndex(o => o.uid === objectUid)
    if (index >= 0)
      this.items.splice(index, 1)
  }

  /** Adds it and returns the one in the draft, which is what later changes go to. */
  private push(object: SceneObject): SceneObject {
    this.items.push(object)
    return this.items.at(-1)!
  }
}
