import type { Vec3 } from '@/engine'
import type { FurniturePart } from '@/types'
import * as THREE from 'three'
import { edgeAxis } from '@/engine/doors'
import { ownBox } from '@/engine/geometry'
import { untilted } from '@/engine/rotation'
import { cutDepth, PartSolid } from '@/engine/solid'

export interface CutShape {
  geometry: THREE.BufferGeometry
  edges: THREE.BufferGeometry
}

/** What the shape of a cut part depends on; the same key means the same geometry. */
export function cutKey(part: FurniturePart, round: boolean): string {
  return JSON.stringify([round, part.width_mm, part.height_mm, part.depth_mm, part.cuts.map(c => [c.end, c.long_side, c.angle_deg])])
}

/**
 * The shape of a part with angled cuts, in the same unit space as the shared box
 * (-½…½ on each axis, sized by the mesh's scale). The mesh is what tilts it.
 */
export function cutBox(part: FurniturePart): CutShape {
  const solid = new PartSolid(untilted(part))
  const { min } = ownBox(part)
  const size = sizeOf(part)
  const unit = (p: Vec3) => p.map((value, a) => (value - min[a]!) / size[a]! - 0.5)
  const positions: number[] = []
  const normals: number[] = []
  const lines = new Map<string, number[]>()

  for (const { plane, corners } of solid.faces) {
    const points = corners.map(unit)
    const normal = scaledNormal(plane.normal, size)
    for (let i = 1; i < points.length - 1; i++) {
      positions.push(...points[0]!, ...points[i]!, ...points[i + 1]!)
      normals.push(...normal, ...normal, ...normal)
    }
    points.forEach((p, i) => {
      const ends = [p, points[(i + 1) % points.length]!]
      const key = ends.map(e => e.map(v => (v + 1).toFixed(4)).join()).sort().join('|')
      lines.set(key, ends.flat())
    })
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((positions.length / 3) * 2), 2))
  const edges = new THREE.BufferGeometry()
  edges.setAttribute('position', new THREE.Float32BufferAttribute([...lines.values()].flat(), 3))

  return { geometry, edges }
}

/** A round tube with its ends cut: the rings at the ends of the cylinder are slid back to the saw line. */
export function cutCylinder(part: FurniturePart, cylinder: THREE.BufferGeometry): CutShape {
  const geometry = cylinder.clone()
  geometry.userData = {}
  const size = sizeOf(part)
  const box = ownBox(part)
  const position = geometry.getAttribute('position') as THREE.BufferAttribute
  const normal = geometry.getAttribute('normal') as THREE.BufferAttribute
  const lengthwise = size.indexOf(Math.max(...size))

  for (const cut of part.cuts) {
    const end = edgeAxis(cut.end)
    const long = edgeAxis(cut.long_side)
    if (end.axis !== lengthwise)
      continue

    const depth = cutDepth(box, part.cuts, cut) / size[end.axis]!
    const slant: Vec3 = [0, 0, 0]
    slant[end.axis] = end.side * size[long.axis]!
    slant[long.axis] = -long.side * depth * size[end.axis]!
    const capNormal = scaledNormal(slant, size)

    for (let i = 0; i < position.count; i++) {
      if (position.getComponent(i, end.axis) * end.side < 0.25)
        continue
      const fromLong = 0.5 - position.getComponent(i, long.axis) * long.side
      position.setComponent(i, end.axis, end.side * (0.5 - depth * fromLong))
      if (Math.abs(normal.getComponent(i, end.axis)) > 0.5)
        normal.setXYZ(i, ...capNormal)
    }
  }
  position.needsUpdate = true
  geometry.computeBoundingSphere()
  geometry.computeBoundingBox()

  return { geometry, edges: new THREE.EdgesGeometry(geometry, 30) }
}

function sizeOf(part: FurniturePart): Vec3 {
  return [part.width_mm, part.height_mm, part.depth_mm].map(value => Math.max(value, 1)) as Vec3
}

/** Normals are divided by the mesh's scale on the way to the screen, so they start out multiplied by it. */
function scaledNormal(normal: Vec3, size: Vec3): Vec3 {
  const scaled = normal.map((value, a) => value * size[a]!) as Vec3
  const length = Math.hypot(...scaled) || 1

  return scaled.map(value => value / length) as Vec3
}
