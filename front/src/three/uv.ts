import * as THREE from 'three'

export interface UvMapping {
  /** Size of the part along X, Y and Z, mm. */
  size: [number, number, number]
  /** Real width of one repetition of the texture, mm. */
  width: number
  /** Grain across the part's length instead of along it. */
  rotated: boolean
  /** Shifts the pattern, so two parts don't show the very same piece of it. */
  seed: string
}

type Axis = 0 | 1 | 2

/** Which way the grain runs on a part: its longest side, or the next one when rotated. */
export function grainAxis(size: [number, number, number], rotated: boolean): Axis {
  const order = ([0, 1, 2] as Axis[]).sort((a, b) => size[b] - size[a])

  return order[rotated ? 1 : 0]!
}

/** The (u, v) axes of the face whose normal is `normal`: u follows the grain when the face has it. */
export function faceAxes(normal: Axis, grain: Axis, size: [number, number, number]): [Axis, Axis] {
  const [a, b] = ([0, 1, 2] as Axis[]).filter(axis => axis !== normal) as [Axis, Axis]
  if (a === grain)
    return [a, b]
  if (b === grain)
    return [b, a]

  return size[a] >= size[b] ? [a, b] : [b, a]
}

/** Writes UVs that count repetitions of the texture at its real size. Positions span -½…½ of `size`, whatever the scale. */
export function mapBox(geometry: THREE.BufferGeometry, mapping: UvMapping) {
  const { size, width } = mapping
  const grain = grainAxis(size, mapping.rotated)
  const [du, dv] = offsetOf(mapping.seed)
  const position = geometry.getAttribute('position')
  const normal = geometry.getAttribute('normal')
  const uv = geometry.getAttribute('uv') as THREE.BufferAttribute
  const extent = extentOf(position)

  for (let i = 0; i < position.count; i++) {
    const n = [Math.abs(normal.getX(i)), Math.abs(normal.getY(i)), Math.abs(normal.getZ(i))]
    const facing = n.indexOf(Math.max(...n)) as Axis
    const [u, v] = faceAxes(facing, grain, size)
    const at = (axis: Axis) => (position.getComponent(i, axis) / extent[axis]) * size[axis]
    uv.setXY(i, at(u) / width + du, at(v) / width + dv)
  }
  uv.needsUpdate = true
}

/** The same for a round bar: along its length, and around it. `around` holds the original UVs, whose u goes once around. */
export function mapCylinder(geometry: THREE.BufferGeometry, around: THREE.BufferAttribute, mapping: UvMapping) {
  const { size, width } = mapping
  const axis = grainAxis(size, false)
  const girth = Math.PI * Math.min(...size)
  const [du, dv] = offsetOf(mapping.seed)
  const position = geometry.getAttribute('position')
  const uv = geometry.getAttribute('uv') as THREE.BufferAttribute

  for (let i = 0; i < position.count; i++) {
    const along = position.getComponent(i, axis) * size[axis] / width + du
    const across = around.getX(i) * girth / width + dv
    uv.setXY(i, mapping.rotated ? across : along, mapping.rotated ? along : across)
  }
  uv.needsUpdate = true
}

function extentOf(position: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): [number, number, number] {
  const max: [number, number, number] = [0, 0, 0]
  for (let i = 0; i < position.count; i++) {
    for (const axis of [0, 1, 2] as Axis[])
      max[axis] = Math.max(max[axis], Math.abs(position.getComponent(i, axis)))
  }

  return max.map(value => (value * 2) || 1) as [number, number, number]
}

/** Two stable numbers in 0…1 from a text. */
function offsetOf(seed: string): [number, number] {
  let hash = 2166136261
  for (const char of seed)
    hash = Math.imul(hash ^ char.charCodeAt(0), 16777619)
  hash >>>= 0

  return [(hash & 0xFFFF) / 0x10000, (hash >>> 16) / 0x10000]
}
