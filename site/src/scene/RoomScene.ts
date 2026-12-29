import type { Surfaces } from './materials'
import * as THREE from 'three'
import { grainedBox } from './materials'

const WIDTH = 3.4
const DEPTH = 2.5
const HEIGHT = 2.25
const THICK = 0.08
/** The furniture stands against the back wall, on the origin. */
const BACK = -0.22

/** The corner of a living room, cut open like a doll's house. */
export class RoomScene {
  readonly group = new THREE.Group()
  private readonly lamp = new THREE.PointLight('#ffc98a', 0, 6, 1.6)
  private readonly built: Array<{ object: THREE.Object3D, from: number }> = []

  constructor(surfaces: Surfaces) {
    const wall = new THREE.MeshStandardMaterial({ color: '#b0604a', roughness: 0.95 })
    const trim = new THREE.MeshStandardMaterial({ color: '#fffaf5', roughness: 0.6 })
    const cloth = new THREE.MeshStandardMaterial({ color: '#cbb39c', roughness: 1 })
    const dark = new THREE.MeshStandardMaterial({ color: '#331d14', roughness: 0.5 })
    const leaf = new THREE.MeshStandardMaterial({ color: '#5f6b3c', roughness: 0.8, side: THREE.DoubleSide })
    const clay = new THREE.MeshStandardMaterial({ color: '#c24039', roughness: 0.75 })
    const middle = BACK + DEPTH / 2

    const floor = box(WIDTH, 0.06, DEPTH, surfaces.floor, 0, -0.032, middle)
    floor.geometry = grainedBox(WIDTH, 0.06, DEPTH, 1.5)
    this.add(floor, 0)
    this.add(box(WIDTH + THICK, HEIGHT, THICK, wall, -THICK / 2, HEIGHT / 2, BACK - THICK / 2), 0.15)

    // The left wall, around its window...
    const x = -WIDTH / 2 - THICK / 2
    const side = new THREE.Group()
    const [from, to, sill, top] = [0.45, 1.65, 0.85, 1.85]
    const slab = (z0: number, z1: number, y0: number, y1: number) => box(THICK, y1 - y0, z1 - z0, wall, x, (y0 + y1) / 2, BACK + (z0 + z1) / 2)
    side.add(slab(0, from, 0, HEIGHT), slab(to, DEPTH, 0, HEIGHT), slab(from, to, 0, sill), slab(from, to, top, HEIGHT))
    for (const [z, y, w, h] of [[(from + to) / 2, sill, to - from + 0.06, 0.05], [(from + to) / 2, top, to - from + 0.06, 0.05], [from, (sill + top) / 2, 0.05, top - sill], [to, (sill + top) / 2, 0.05, top - sill], [(from + to) / 2, (sill + top) / 2, 0.035, top - sill]] as const)
      side.add(box(THICK + 0.03, h, w, trim, x, y, BACK + z))
    this.add(side, 0.25)

    const rug = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.72, 0.012, 64), cloth)
    rug.position.set(0.2, 0.006, middle + 0.35)
    const picture = new THREE.Group()
    picture.add(box(0.62, 0.8, 0.03, dark, 0.32, 1.45, BACK + 0.015), box(0.54, 0.72, 0.01, cloth, 0.32, 1.45, BACK + 0.032))
    const sun = new THREE.Mesh(new THREE.CircleGeometry(0.15, 48), clay)
    sun.position.set(0.36, 1.53, BACK + 0.038)
    picture.add(sun)
    this.add(rug, 0.4)
    this.add(picture, 0.55)
    this.add(this.plant(clay, leaf), 0.6)

    const books = new THREE.Group()
    ;[[0.2, '#c2955a'], [0.17, '#331d14'], [0.19, '#c9732e']].forEach(([w, color], i) =>
      books.add(box(w as number, 0.03, 0.14, new THREE.MeshStandardMaterial({ color, roughness: 0.8 }), 0.42, 0.795 + i * 0.03, 0)))
    this.add(books, 0.65)

    const pendant = new THREE.Group()
    const shade = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.16, 40, 1, true), new THREE.MeshStandardMaterial({ color: '#331d14', side: THREE.DoubleSide, roughness: 0.5 }))
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.045, 20, 14), new THREE.MeshBasicMaterial({ color: '#ffe2b8' }))
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.5), dark)
    cord.position.y = 0.33
    bulb.position.y = -0.04
    pendant.add(shade, bulb, cord)
    pendant.position.set(-0.95, 1.68, 0.35)
    this.lamp.position.set(-0.95, 1.55, 0.35)
    this.add(pendant, 0.7)
    this.group.add(this.lamp)
  }

  /** `amount` 0 to 1: the floor, then the walls, then what's in it. */
  update(amount: number): void {
    this.group.visible = amount > 0.001
    for (const { object, from } of this.built) {
      const way = THREE.MathUtils.smoothstep(amount, from, from + 0.3)
      object.visible = way > 0
      object.scale.set(1, Math.max(way, 0.001), 1)
    }
    this.lamp.intensity = 2.6 * THREE.MathUtils.smoothstep(amount, 0.8, 1)
  }

  private plant(clay: THREE.Material, leaf: THREE.Material): THREE.Group {
    const plant = new THREE.Group()
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.048, 0.11, 32), clay)
    pot.position.y = 0.055
    plant.add(pot)
    const shape = new THREE.Shape()
    shape.moveTo(0, 0)
    shape.quadraticCurveTo(0.05, 0.12, 0, 0.27)
    shape.quadraticCurveTo(-0.05, 0.12, 0, 0)
    for (let i = 0; i < 9; i++) {
      const blade = new THREE.Mesh(new THREE.ShapeGeometry(shape, 8), leaf)
      blade.position.y = 0.09
      blade.rotation.set(0.25 + (i % 3) * 0.2, i * 2.4, 0, 'YXZ')
      plant.add(blade)
    }
    plant.position.set(-0.5, 0.78, 0)

    return plant
  }

  private add(object: THREE.Object3D, from: number): void {
    object.traverse((o) => {
      o.castShadow = true
      o.receiveShadow = true
    })
    // In a group on the floor, so that it grows from there and not from its own middle...
    const grown = new THREE.Group().add(object)
    this.built.push({ object: grown, from })
    this.group.add(grown)
  }
}

function box(w: number, h: number, d: number, material: THREE.Material, x: number, y: number, z: number): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material)
  mesh.position.set(x, y, z)

  return mesh
}
