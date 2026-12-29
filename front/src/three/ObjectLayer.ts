import type { TransformControls } from 'three/addons/controls/TransformControls.js'
import type { SceneObject } from '@/types'
import * as THREE from 'three'
import { normalizeAngle } from '@/domain/house'
import { scaled } from '@/domain/scene'
import { syncSceneObjects } from './models'
import { mm, toMm } from './units'

type ObjectGizmo = 'translate' | 'rotate' | 'scale'

interface ObjectLayerOptions {
  objects: () => readonly SceneObject[]
  /** What else they can stand on. */
  scenery: THREE.Object3D[]
  stepMm: number
  /** The gizmo moved, turned or scaled one. */
  change: (uid: string, patch: Partial<SceneObject>) => void
}

/** The imported models of a 3D view, and the view's gizmo while it holds one of them. */
export class ObjectLayer {
  readonly group = new THREE.Group()
  private readonly transform: TransformControls
  private readonly options: ObjectLayerOptions
  /** The one being dragged, as it was at first. */
  private start: SceneObject | null = null

  constructor(transform: TransformControls, options: ObjectLayerOptions) {
    this.transform = transform
    this.options = options
    transform.addEventListener('mouseDown', () => {
      const object = this.find(transform.object?.userData.objectUid)
      this.start = object ? { ...object } : null
    })
    transform.addEventListener('objectChange', () => {
      if (this.start && this.holding)
        options.change(this.start.uid, this.read(this.start))
    })
  }

  /** Whether the gizmo is on one of them. */
  get holding(): boolean {
    return Boolean(this.transform.object?.userData.objectUid)
  }

  sync(selectedUid: string | null): void {
    syncSceneObjects(this.group, this.options.objects(), selectedUid)
  }

  /** Gives the gizmo to one of them; false when it isn't drawn. `flat` is for the plan, where it doesn't go up. */
  hold(uid: string | null, mode: ObjectGizmo, flat = false): boolean {
    const { transform } = this
    const node = this.node(uid)
    if (!node)
      return false

    transform.setMode(mode)
    transform.setRotationSnap(Math.PI / 12)
    transform.showX = transform.showZ = mode !== 'rotate'
    transform.showY = !flat || mode === 'rotate'
    if (transform.object !== node)
      transform.attach(node)

    return true
  }

  /** Height (mm) of the top of whatever is right under its middle, or of everything there; 0 for the floor. */
  surfaceFor(uid: string, on: 'below' | 'top'): number {
    const node = this.node(uid)
    const object = this.find(uid)
    if (!node || !object)
      return 0

    const from = on === 'top' ? 50 : mm(object.y_mm + object.height_mm)
    const ray = new THREE.Raycaster(new THREE.Vector3(node.position.x, from, node.position.z), new THREE.Vector3(0, -1, 0))
    ray.params.Line.threshold = 0
    const hit = ray.intersectObjects([...this.options.scenery, this.group], true).find(({ object: mesh }) => {
      for (let at: THREE.Object3D | null = mesh; at; at = at.parent) {
        if (at === node)
          return false
      }
      return mesh instanceof THREE.Mesh
    })

    return hit ? Math.max(0, toMm(hit.point.y)) : 0
  }

  private find(uid: string | undefined): SceneObject | undefined {
    return this.options.objects().find(o => o.uid === uid)
  }

  private node(uid: string | null): THREE.Object3D | undefined {
    return this.group.children.find(child => child.userData.objectUid === uid)
  }

  /** Where the gizmo left it, as sizes and positions. */
  private read(start: SceneObject): Partial<SceneObject> {
    const node = this.transform.object!
    const { stepMm } = this.options
    if (this.transform.mode === 'rotate')
      return { rotation_deg: yawOf(node) }
    if (this.transform.mode === 'scale') {
      // Whichever handle is pulled, the model keeps its proportions...
      const factor = node.scale.toArray().reduce((far, s) => Math.abs(s - 1) > Math.abs(far - 1) ? s : far, 1)
      return scaled(start, Math.max(factor, 0.01))
    }

    return { x_mm: toMm(node.position.x, stepMm), y_mm: Math.max(0, toMm(node.position.y, stepMm)), z_mm: toMm(node.position.z, stepMm) }
  }
}

/** Turn about the vertical, from where the front points: Euler angles flip past ±90°. */
export function yawOf(node: THREE.Object3D): number {
  const front = new THREE.Vector3(0, 0, 1).applyQuaternion(node.quaternion)
  return normalizeAngle(Math.round(THREE.MathUtils.radToDeg(Math.atan2(front.x, front.z))))
}
