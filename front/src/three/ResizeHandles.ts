import type { PartAxis } from '@/domain/furniture'
import type { Box } from '@/engine'
import * as THREE from 'three'
import { mm } from './units'

/** One grip: the face it moves, along `axis`, on the max (`1`) or min (`-1`) side. */
export interface FaceHandle {
  axis: PartAxis
  side: 1 | -1
}

/** Grip size as a fraction of its distance to the camera, so it looks the same at any zoom. */
const SCREEN_SIZE = 0.02
const AXIS_COLORS = ['#ef4444', '#22c55e', '#3b82f6'] as const
const HOVER_COLOR = '#facc15'

// Arrow pointing up (+Y) with its base at the origin; turned to each face's normal...
const arrow = new THREE.ConeGeometry(0.5, 1.4, 20).translate(0, 0.7, 0)
const knob = new THREE.SphereGeometry(0.42, 16, 12)
// Shared by every grip of every viewport: `disposeObject` must leave them alone...
arrow.userData.shared = true
knob.userData.shared = true

function gripMaterial(color: string): THREE.MeshBasicMaterial {
  // Drawn over the parts, so a grip behind the furniture can still be grabbed.
  // Flat, untoned colours (the axis colours of the move gizmo), always on top...
  const material = new THREE.MeshBasicMaterial({ color, depthTest: false, depthWrite: false, toneMapped: false })
  material.userData.shared = true

  return material
}

const AXIS_MATERIALS = AXIS_COLORS.map(gripMaterial)
const HOVER_MATERIAL = gripMaterial(HOVER_COLOR)

/**
 * Arrow grips on the faces of the box around the selection, to stretch or shrink it by
 * dragging one face along its axis. Only builds and picks the grips; the
 * dragging itself (and what a drag means for the parts) is up to the viewport.
 */
export class ResizeHandles {
  readonly group = new THREE.Group()
  private hovered: THREE.Group | null = null
  private key = ''

  constructor() {
    this.group.name = 'resize-handles'
    this.group.renderOrder = 30
  }

  /**
   * Puts grips on both faces of each axis in `axes` (rebuilt only when something changes); `tilt` turns the box about
   * its middle.
   */
  show(box: Box, axes: PartAxis[], tilt = new THREE.Quaternion()): void {
    const key = `${box.min.join()}|${box.max.join()}|${axes.join()}|${tilt.toArray().join()}`
    this.group.visible = true
    if (key === this.key)
      return

    const hovered = this.hovered?.userData.handle as FaceHandle | undefined
    this.clear()
    this.key = key

    const size = box.max.map((max, i) => mm(max - box.min[i]!))
    const centre = new THREE.Vector3(...box.max.map((max, i) => mm(max + box.min[i]!) / 2))

    for (const axis of axes) {
      for (const side of [1, -1] as const) {
        const normal = new THREE.Vector3().setComponent(axis, side).applyQuaternion(tilt)
        const face = centre.clone().addScaledVector(normal, size[axis]! / 2)
        const grip = new THREE.Group()
        grip.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal)
        grip.userData = { handle: { axis, side } satisfies FaceHandle, face, normal }

        const material = hovered?.axis === axis && hovered.side === side ? HOVER_MATERIAL : AXIS_MATERIALS[axis]!
        for (const geometry of [arrow, knob]) {
          const mesh = new THREE.Mesh(geometry, material)
          mesh.renderOrder = 30
          grip.add(mesh)
        }
        if (material === HOVER_MATERIAL)
          this.hovered = grip
        this.group.add(grip)
      }
    }
  }

  hide(): void {
    this.group.visible = false
  }

  /** Keeps the grips the same size on screen, just outside their face. */
  update(camera: THREE.Camera): void {
    if (!this.group.visible)
      return

    for (const grip of this.group.children) {
      const { face, normal } = grip.userData as { face: THREE.Vector3, normal: THREE.Vector3 }
      const scale = camera instanceof THREE.OrthographicCamera
        ? ((camera.top - camera.bottom) / camera.zoom) * SCREEN_SIZE
        : camera.position.distanceTo(face) * SCREEN_SIZE
      grip.scale.setScalar(scale)
      grip.position.copy(face).addScaledVector(normal, scale * 0.6)
    }
  }

  /** The grip under the pointer, if any. */
  pick(raycaster: THREE.Raycaster): FaceHandle | null {
    if (!this.group.visible)
      return null

    const hit = raycaster.intersectObjects(this.group.children, true)[0]
    return (hit?.object.parent?.userData.handle as FaceHandle | undefined) ?? null
  }

  /** Lights up the grip under the pointer (or none). */
  hover(handle: FaceHandle | null): void {
    const grip = handle ? this.gripOf(handle) : null
    if (grip === this.hovered)
      return

    this.paint(this.hovered, false)
    this.paint(grip, true)
    this.hovered = grip
  }

  /** The face centre of a grip, in metres (where a drag along its axis starts). */
  faceOf(handle: FaceHandle): THREE.Vector3 | null {
    return (this.gripOf(handle)?.userData.face as THREE.Vector3 | undefined)?.clone() ?? null
  }

  /** The way a grip pulls its face outwards. */
  directionOf(handle: FaceHandle): THREE.Vector3 | null {
    return (this.gripOf(handle)?.userData.normal as THREE.Vector3 | undefined)?.clone() ?? null
  }

  dispose(): void {
    this.clear()
  }

  private gripOf(handle: FaceHandle): THREE.Group | null {
    return (this.group.children.find((g) => {
      const h = g.userData.handle as FaceHandle
      return h.axis === handle.axis && h.side === handle.side
    }) as THREE.Group | undefined) ?? null
  }

  private paint(grip: THREE.Group | null, hovered: boolean): void {
    if (!grip)
      return

    const { axis } = grip.userData.handle as FaceHandle
    for (const child of grip.children)
      (child as THREE.Mesh).material = hovered ? HOVER_MATERIAL : AXIS_MATERIALS[axis]!
  }

  private clear(): void {
    // Geometry and materials are shared by every grip: only the groups go...
    this.group.clear()
    this.hovered = null
    this.key = ''
  }
}
