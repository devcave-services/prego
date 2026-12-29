import type { Surfaces } from './materials'
import * as THREE from 'three'
import { grainedBox, ramp } from './materials'
import showcase from './showcase.json'

type Triple = [number, number, number]

interface Pose { position: THREE.Vector3, quaternion: THREE.Quaternion }

interface Piece {
  mesh: THREE.Mesh
  home: THREE.Vector3
  exploded: THREE.Vector3
  cut: Pose
  /** When it leaves, between the first piece (0) and the last (1). */
  turn: number
}

const MM = 0.001
const vector = (v: number[]) => new THREE.Vector3(...(v.map(n => n * MM) as Triple))
const [WIDTH, HEIGHT, DEPTH] = showcase.totals.size.map(n => n * MM) as Triple
/** How far apart the pieces leave one another. */
const STAGGER = 0.55
const SHEET_GAP = 0.14

/** How each scene shows it: 0 to 1 each. */
export interface SideboardState {
  exploded: number
  open: number
  xray: number
  cut: number
}

/** The sideboard the application worked out, taken apart, opened, seen through and laid on its sheets. */
export class Sideboard {
  readonly group = new THREE.Group()
  private readonly pieces: Piece[]
  private readonly stock: THREE.MeshStandardMaterial[] = []
  private readonly stockGroup = new THREE.Group()
  private readonly solids: THREE.MeshStandardMaterial[]
  private readonly outline = new THREE.LineBasicMaterial({ color: '#331d14', transparent: true, opacity: 0.35 })
  private readonly fasteners: Array<{ mesh: THREE.InstancedMesh, list: typeof showcase.fasteners }>

  constructor(surfaces: Surfaces) {
    // Its own copies, because they fade on their own...
    const own = { wood: surfaces.wood.clone(), white: surfaces.white.clone(), back: surfaces.back.clone(), steel: surfaces.steel.clone() }
    this.solids = Object.values(own)
    const cuts = this.layStock()
    const turns = new Map([...cuts].sort(([, a], [, b]) => a.position.x - b.position.x).map(([part], i, all) => [part, i / (all.length - 1)]))

    this.pieces = showcase.parts.map((part, i) => {
      const size = part.size.map(n => n * MM) as Triple
      const mesh = new THREE.Mesh(grainedBox(...size, 1, i), own[part.material as keyof typeof own])
      mesh.castShadow = true
      mesh.receiveShadow = true
      mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry), this.outline))
      this.group.add(mesh)
      const home = vector(part.centre).sub(new THREE.Vector3(WIDTH / 2, 0, DEPTH / 2))

      return { mesh, home, exploded: explode(home, part.material), cut: cuts.get(i)!, turn: turns.get(i)! }
    })

    this.fasteners = this.createFasteners()
    this.group.add(this.stockGroup)
  }

  update({ exploded, open, xray, cut }: SideboardState): void {
    for (const { mesh, home, exploded: apart, cut: flat, turn } of this.pieces) {
      mesh.position.lerpVectors(home, apart, exploded)
      mesh.quaternion.identity()
      if (cut <= 0)
        continue
      const way = ramp(cut, turn * STAGGER, turn * STAGGER + 1 - STAGGER)
      mesh.position.lerp(flat.position, way)
      mesh.position.y += Math.sin(way * Math.PI) * 0.45
      mesh.quaternion.slerp(flat.quaternion, way)
    }
    if (open > 0)
      this.openUp(open)

    for (const material of this.solids) {
      const seeThrough = xray > 0.001
      if (material.transparent !== seeThrough) {
        material.transparent = seeThrough
        material.depthWrite = !seeThrough
        material.needsUpdate = true
      }
      material.opacity = 1 - xray * 0.9
    }
    this.pieces.forEach(({ mesh }) => (mesh.castShadow = xray < 0.5))
    this.outline.color.set('#331d14').lerp(new THREE.Color('#fffaf5'), xray)
    this.outline.opacity = 0.35 + xray * 0.25

    this.driveFasteners(xray)
    this.stockGroup.visible = cut > 0.01
    this.stock.forEach(material => (material.opacity = ramp(cut, 0, 0.35)))
  }

  /** Doors swing one after the other, drawers slide out like steps. */
  private openUp(open: number): void {
    const offset = new THREE.Vector3(WIDTH / 2, 0, DEPTH / 2)
    showcase.motions.forEach((motion, i) => {
      const amount = ramp(open, i * 0.1, i * 0.1 + 0.6)
      const slide = motion.kind === 'slide'
      const axis = new THREE.Vector3(...(motion.axis as Triple))
      const pivot = vector(motion.pivot).sub(offset)
      const turn = new THREE.Quaternion().setFromAxisAngle(axis, slide ? 0 : THREE.MathUtils.degToRad(motion.limit * (i ? 0.75 : 0.95)) * amount)

      for (const index of motion.parts) {
        const { mesh } = this.pieces[index]!
        if (slide)
          mesh.position.addScaledVector(axis, motion.limit * MM * amount * (1 - (i - 2) * 0.3))
        else
          mesh.position.sub(pivot).applyQuaternion(turn).add(pivot)
        mesh.quaternion.premultiply(turn)
      }
    })
  }

  /** The sheets and the bar on the bench, and where each piece lies on them. */
  private layStock(): Map<number, Pose> {
    const poses = new Map<number, Pose>()
    const [wood, back, white, bar] = ['wood', 'back', 'white', 'steel'].map(m => showcase.stock.find(s => s.material === m)!)
    const [length, width] = [wood!.length * MM, wood!.width * MM]
    const corners: Array<[typeof wood, number, number]> = [
      [wood, -length - SHEET_GAP / 2, -width - SHEET_GAP],
      [white, SHEET_GAP / 2, -width - SHEET_GAP],
      [back, -length - SHEET_GAP / 2, 0],
      [bar, -(bar!.length * MM) / 2, width + SHEET_GAP],
    ]

    for (const [stock, x, z] of corners) {
      if (!stock)
        continue
      const [l, w] = [stock.length * MM, stock.width * MM]
      const material = new THREE.MeshStandardMaterial({ color: '#9a7038', roughness: 0.9, transparent: true })
      const sheet = new THREE.Mesh(new THREE.BoxGeometry(l, 0.012, w), material)
      sheet.position.set(x + l / 2, 0.006, z + w / 2)
      sheet.receiveShadow = true
      this.stock.push(material)
      this.stockGroup.add(sheet)

      for (const piece of stock.cuts) {
        const size = showcase.parts[piece.part]!.size
        const [long, middle, thin] = [0, 1, 2].sort((a, b) => size[b]! - size[a]! || a - b) as Triple
        const along = Math.abs(size[long]! - piece.length) < 1
        poses.set(piece.part, {
          position: new THREE.Vector3(x + (piece.x + piece.length / 2) * MM, 0.012 + size[thin]! * MM / 2, z + (piece.y + piece.width / 2) * MM),
          quaternion: laidFlat(along ? long : middle, thin),
        })
      }
    }

    return poses
  }

  private createFasteners() {
    const kinds = [...new Set(showcase.fasteners.map(f => f.kind))]
    const colors: Record<string, string> = { screw: '#ff9a4d', nail: '#e0b27c', weld: '#ff5a3c', hinge: '#fffaf5', slide: '#fffaf5' }
    const cylinder = new THREE.CylinderGeometry(1, 1, 1, 8)

    return kinds.map((kind) => {
      const list = showcase.fasteners.filter(f => f.kind === kind)
      const material = new THREE.MeshBasicMaterial({ color: colors[kind] ?? '#ff9a4d', transparent: true, depthTest: false })
      const mesh = new THREE.InstancedMesh(cylinder, material, list.length)
      mesh.renderOrder = 5
      mesh.frustumCulled = false
      this.group.add(mesh)

      return { mesh, list }
    })
  }

  /** They come in from outside, along the way they're driven. */
  private driveFasteners(amount: number): void {
    const offset = new THREE.Vector3(WIDTH / 2, 0, DEPTH / 2)
    const up = new THREE.Vector3(0, 1, 0)
    const matrix = new THREE.Matrix4()

    for (const { mesh, list } of this.fasteners) {
      mesh.visible = amount > 0.01
      ;(mesh.material as THREE.MeshBasicMaterial).opacity = amount
      if (!mesh.visible)
        continue
      list.forEach((f, i) => {
        const head = vector(f.head).sub(offset)
        const way = vector(f.tip).sub(offset).sub(head)
        const length = Math.max(way.length(), 0.002)
        way.normalize()
        const radius = Math.max(f.radius * MM, 0.0028)
        const middle = head.addScaledVector(way, length / 2 - (1 - amount) * 0.22)
        mesh.setMatrixAt(i, matrix.compose(middle, new THREE.Quaternion().setFromUnitVectors(up, way), new THREE.Vector3(radius, length, radius)))
      })
      mesh.instanceMatrix.needsUpdate = true
    }
  }
}

/** Away from the middle; the drawers and doors further, in the order they come off. */
function explode(home: THREE.Vector3, material: string): THREE.Vector3 {
  const middle = new THREE.Vector3(0, HEIGHT * 0.62, 0)
  const away = home.clone().sub(middle).multiply(new THREE.Vector3(0.75, 1.15, 3.1))
  if (material === 'steel')
    away.y -= 0.1

  return home.clone().add(away).add(new THREE.Vector3(0, 0.55, 0))
}

/** Turns a piece so that `along` lies on the length of the sheet and `thin` points up. */
function laidFlat(along: number, thin: number): THREE.Quaternion {
  const axes = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  axes[along]!.set(1, 0, 0)
  axes[thin]!.set(0, 1, 0)
  const rest = 3 - along - thin
  axes[rest]!.set(0, 0, 1)
  const matrix = new THREE.Matrix4().makeBasis(axes[0]!, axes[1]!, axes[2]!)
  if (matrix.determinant() < 0) {
    axes[rest]!.negate()
    matrix.makeBasis(axes[0]!, axes[1]!, axes[2]!)
  }

  return new THREE.Quaternion().setFromRotationMatrix(matrix)
}
