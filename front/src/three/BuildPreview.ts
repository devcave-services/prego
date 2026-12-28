import type { Point, Rect } from '@/domain/house'
import * as THREE from 'three'
import { disposeObject } from './dispose'
import { SELECTED } from './theme'
import { mm } from './units'

const GOOD = SELECTED
const BAD = '#ef4444'
const Y = 0.02

/** What the building tools are about to do, drawn over the plan: the room or wall being dragged, or the piece of wall under the pointer. */
export class BuildPreview {
  readonly group = new THREE.Group()

  constructor() {
    this.group.name = 'build-preview'
    this.group.renderOrder = 20
  }

  clear(): void {
    for (const child of [...this.group.children]) {
      child.removeFromParent()
      disposeObject(child)
    }
  }

  room(rect: Rect, height: number, ok: boolean): void {
    this.clear()
    this.block((rect.minX + rect.maxX) / 2, (rect.minZ + rect.maxZ) / 2, rect.maxX - rect.minX, rect.maxZ - rect.minZ, 0, height, 0, ok)
  }

  /** A stretch of wall from `a` to `b`; `bottom` and `top` in mm above the floor. */
  wall(a: Point, b: Point, thickness: number, bottom: number, top: number, ok: boolean): void {
    this.clear()
    const turn = Math.atan2(a.z - b.z, b.x - a.x)
    this.block((a.x + b.x) / 2, (a.z + b.z) / 2, Math.max(Math.hypot(b.x - a.x, b.z - a.z), 1), thickness, bottom, top, turn, ok)
  }

  /** The spot a drag would start from. */
  cursor(point: Point): void {
    this.clear()
    const dot = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.02, 20), new THREE.MeshBasicMaterial({ color: GOOD, depthTest: false, transparent: true, opacity: 0.9 }))
    dot.position.set(mm(point.x), Y, mm(point.z))
    this.group.add(dot)
  }

  private block(x: number, z: number, width: number, depth: number, bottom: number, top: number, turn: number, ok: boolean): void {
    const color = ok ? GOOD : BAD
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(mm(width), mm(top - bottom), mm(Math.max(depth, 1))),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.22, depthWrite: false, depthTest: false }),
    )
    mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry), new THREE.LineBasicMaterial({ color, depthTest: false, transparent: true })))
    mesh.position.set(mm(x), mm((bottom + top) / 2) + Y, mm(z))
    mesh.rotation.y = turn
    this.group.add(mesh)
  }
}

/** Grips in the middle of a selected room's walls, to push and pull them. */
export class WallGrips {
  readonly group = new THREE.Group()

  constructor() {
    this.group.name = 'wall-grips'
  }

  show(grips: Array<{ side: string, point: Point }>, scale: (position: THREE.Vector3) => number): void {
    this.clear()
    for (const { side, point } of grips) {
      const grip = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshBasicMaterial({ color: GOOD, depthTest: false, transparent: true, toneMapped: false }))
      grip.position.set(mm(point.x), 0.15, mm(point.z))
      grip.scale.setScalar(scale(grip.position))
      grip.renderOrder = 30
      grip.userData.side = side
      this.group.add(grip)
    }
  }

  /** Keeps the grips the same size on screen. */
  update(scale: (position: THREE.Vector3) => number): void {
    this.group.children.forEach(grip => grip.scale.setScalar(scale(grip.position)))
  }

  clear(): void {
    for (const child of [...this.group.children]) {
      child.removeFromParent()
      disposeObject(child)
    }
  }
}
