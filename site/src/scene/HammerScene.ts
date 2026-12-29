import type { Surfaces } from './materials'
import * as THREE from 'three'
import { grainedBox } from './materials'

const RAISED = THREE.MathUtils.degToRad(48)
const HANDLE = 0.34
/** Nail above the board: at the start, and what each blow drives in. */
const NAIL = 0.15
const BLOWS = 4
const SWING_S = 0.2
const RETURN_S = 0.55
const FACE = 0.055

/** The hammer of the brand over a board, driving a nail in one blow at a time. */
export class HammerScene {
  readonly group = new THREE.Group()
  private readonly arm = new THREE.Group()
  private readonly nail = new THREE.Group()
  private blows = 0
  /** Seconds into the blow; null while resting. */
  private clock: number | null = null
  private struck = false

  constructor(surfaces: Surfaces) {
    const steel = new THREE.MeshStandardMaterial({ color: '#8d8985', metalness: 0.9, roughness: 0.28 })
    const iron = new THREE.MeshStandardMaterial({ color: '#3a3431', metalness: 0.75, roughness: 0.42 })
    const board = new THREE.Mesh(grainedBox(1.5, 0.09, 0.3, 1), surfaces.wood)
    board.position.set(0.55, -0.045, 0)
    this.nail.add(cylinder(0.0055, 0.0055, 0.2, steel, -0.1), cylinder(0.017, 0.015, 0.006, steel, -0.003))
    this.arm.add(hammer(iron, steel, surfaces.wood))
    this.group.add(board, this.nail, this.arm)

    // Nails already in, to say what comes next...
    for (const x of [0.22, 0.44]) {
      const flush = cylinder(0.017, 0.015, 0.006, steel, 0.002)
      flush.position.x = x
      this.group.add(flush)
    }
    this.group.traverse((o) => {
      o.castShadow = true
      o.receiveShadow = true
    })
    this.pose(RAISED)
  }

  get busy(): boolean {
    return this.clock !== null
  }

  strike(): void {
    if (this.busy)
      return
    if (this.blows === BLOWS) {
      this.blows = 0
      this.pose(RAISED)
    }
    this.clock = 0
    this.struck = false
  }

  /** Moves on by `dt` seconds. */
  advance(dt: number): void {
    if (this.clock === null)
      return
    this.clock += dt
    if (this.clock < SWING_S) {
      const way = this.clock / SWING_S
      this.pose(RAISED * (1 + 0.18 * Math.sin(way * Math.PI)) * (1 - way ** 3))

      return
    }
    if (!this.struck) {
      this.struck = true
      this.blows++
    }
    const back = Math.min((this.clock - SWING_S) / RETURN_S, 1)
    this.pose(RAISED * (1 - (1 - back) ** 3))
    if (back === 1)
      this.clock = null
  }

  private get nailTop(): number {
    return NAIL * (1 - this.blows / BLOWS) + 0.004
  }

  private pose(angle: number): void {
    this.nail.position.y = this.nailTop
    this.arm.position.set(HANDLE, this.nailTop + FACE, 0)
    this.arm.rotation.z = -angle
  }
}

/** Lying as it hits: the face down at the left end, the handle to the right as far as the hand. */
function hammer(iron: THREE.Material, steel: THREE.Material, wood: THREE.Material): THREE.Group {
  const group = new THREE.Group()
  const claw = new THREE.Shape()
  // It sweeps back over the handle, as on any hammer that pulls nails...
  claw.moveTo(0.02, 0.018)
  claw.lineTo(-0.02, 0.018)
  claw.bezierCurveTo(-0.022, 0.062, 0.002, 0.1, 0.062, 0.112)
  claw.bezierCurveTo(0.034, 0.092, 0.018, 0.062, 0.02, 0.018)
  // Two prongs, with the gap that pulls nails out...
  for (const side of [-1, 1]) {
    const prong = new THREE.Mesh(new THREE.ExtrudeGeometry(claw, { depth: 0.011, bevelEnabled: true, bevelSize: 0.0025, bevelThickness: 0.0025, bevelSegments: 2, curveSegments: 16 }), iron)
    prong.position.z = side * 0.0095 - 0.0055
    group.add(prong)
  }
  const cheek = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.023, 0.05, 8), iron)
  cheek.rotation.y = Math.PI / 8
  group.add(cheek, cylinder(0.015, 0.018, 0.02, iron, -0.032), cylinder(0.021, 0.021, 0.018, steel, FACE * -1 + 0.009 + 0.004), cylinder(0.021, 0.018, 0.004, steel, -FACE + 0.002))

  const profile = [[0.0, 0], [0.0125, 0], [0.0125, 0.08], [0.0105, 0.16], [0.0145, 0.28], [0.0165, 0.35], [0.0135, 0.385], [0, 0.39]].map(([r, l]) => new THREE.Vector2(r, l))
  const curve = new THREE.SplineCurve(profile.slice(1, -1))
  const handle = new THREE.Mesh(new THREE.LatheGeometry([profile[0]!, ...curve.getPoints(40), profile.at(-1)!], 28), wood)
  handle.rotation.z = -Math.PI / 2
  handle.scale.set(1.25, 1, 0.9)
  handle.position.x = -0.022
  group.add(handle)
  group.position.x = -HANDLE

  return group
}

function cylinder(top: number, bottom: number, height: number, material: THREE.Material, y: number): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(top, bottom, height, 28), material)
  mesh.position.y = y

  return mesh
}
