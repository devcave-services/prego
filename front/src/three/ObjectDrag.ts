import type { SceneObject } from '@/types'
import * as THREE from 'three'
import { normalizeAngle } from '@/domain/house'
import { scaled } from '@/domain/scene'
import { toMm } from './units'

export type ObjectGizmo = 'translate' | 'rotate' | 'scale'

/** One drag of an imported model with TransformControls: turns where the gizmo left it into sizes and positions. */
export class ObjectDrag {
  private readonly start: SceneObject

  constructor(object: SceneObject) {
    this.start = { ...object }
  }

  read(node: THREE.Object3D, mode: ObjectGizmo, stepMm: number): Partial<SceneObject> {
    if (mode === 'rotate') {
      // Yaw from where the front points: Euler angles flip past ±90°...
      const front = new THREE.Vector3(0, 0, 1).applyQuaternion(node.quaternion)
      return { rotation_deg: normalizeAngle(Math.round(THREE.MathUtils.radToDeg(Math.atan2(front.x, front.z)))) }
    }
    if (mode === 'scale') {
      // Whichever handle is pulled, the model keeps its proportions...
      const factor = node.scale.toArray().reduce((far, s) => Math.abs(s - 1) > Math.abs(far - 1) ? s : far, 1)
      return scaled(this.start, Math.max(factor, 0.01))
    }

    return { x_mm: toMm(node.position.x, stepMm), y_mm: Math.max(0, toMm(node.position.y, stepMm)), z_mm: toMm(node.position.z, stepMm) }
  }
}

/** Shows only the handles that make sense for a model: it turns about the vertical, and on the plan it doesn't go up. */
export function showObjectHandles(transform: { showX: boolean, showY: boolean, showZ: boolean }, mode: ObjectGizmo, flat = false) {
  transform.showX = mode !== 'rotate'
  transform.showZ = mode !== 'rotate'
  transform.showY = !flat || mode === 'rotate'
}

/** Height (mm) of the top of whatever is under the middle of `node`, looking down from `from` metres; 0 for the floor. */
export function surfaceUnder(node: THREE.Object3D, scene: THREE.Object3D[], from: number): number {
  const ray = new THREE.Raycaster(new THREE.Vector3(node.position.x, from, node.position.z), new THREE.Vector3(0, -1, 0))
  ray.params.Line.threshold = 0
  const hit = ray.intersectObjects(scene, true).find(({ object }) => {
    for (let at: THREE.Object3D | null = object; at; at = at.parent) {
      if (at === node)
        return false
    }
    return object instanceof THREE.Mesh
  })

  return hit ? Math.max(0, toMm(hit.point.y)) : 0
}
