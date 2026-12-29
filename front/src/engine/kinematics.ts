import type { AnalysisSettings } from './settings'
import type { FurniturePart, Material, MechanismKind, Mounting } from '@/types'
import type { AnalysisInput, Box, ResolvedMechanism, Vec3 } from './types'
import { capacityOf, createContext, GRAVITY } from './context'
import { edgeAxis, hingeEdges, swing } from './doors'
import { center, extent, ownBox, partBox, planeAxes, thicknessAxis, union } from './geometry'
import { ownDirection } from './rotation'
import { clamp } from '@/lib/numbers'

/** Unit quaternion `[x, y, z, w]`. */
export type Quat = [number, number, number, number]

/** `world = rotate(q, rest) + t`, in furniture millimetres. */
export interface RigidTransform {
  q: Quat
  t: Vec3
}

/** Faces closer than this do not count as hitting each other (mm). */
const TOUCH_TOLERANCE_MM = 1
/** Pull-out a cup hinge plate takes in normal use, before the receiving material's factor. */
const HINGE_PULL_N = 120

/** How a mechanism moves, in furniture millimetres. */
export interface MechanismFrame {
  uid: string
  kind: MechanismKind
  name: string
  partUids: string[]
  /** Hinge: a point on the rotation axis. Slide: centre of the moving parts at rest. */
  pivot: Vec3
  /** Hinge: rotation axis (a positive angle opens). Slide: direction it pulls out. */
  axis: Vec3
  /** Hinge: from the axis toward the free edge, at rest. */
  reach: Vec3
  /** Side the part opens toward. */
  outward: Vec3
  /** Hinge: axis to free edge. Slide: depth of the drawer. */
  span: number
  /** Hinge: length along the hinge line. */
  length: number
  limit: number
  hinges: number
  anchorUid: string | null
  swing: 'side' | 'lift' | 'drop' | 'slide'
}

/**
 * Builds the motion of each mechanism. Hinges turn about the hinge edge of the
 * door's outer face (close to how an overlay cup hinge moves), slides pull the
 * parts straight out of the front.
 */
export function mechanismFrames(parts: FurniturePart[], mechanisms: ResolvedMechanism[]): MechanismFrame[] {
  const byUid = new Map(parts.map(p => [p.uid, p]))
  const moving = new Set(mechanisms.flatMap(m => m.part_uids))
  const fixed = union(parts.filter(p => !moving.has(p.uid)).map(partBox))

  return mechanisms.flatMap((m): MechanismFrame[] => {
    const members = m.part_uids.map(uid => byUid.get(uid)).filter((p): p is FurniturePart => !!p)
    if (!members.length)
      return []

    const all = union(members.map(partBox))!
    const fixedCenter = fixed ? center(fixed) : center(all)

    if (m.kind === 'slide') {
      const dir = center(all)[2] >= fixedCenter[2] ? 1 : -1
      const axis: Vec3 = [0, 0, dir]
      return [{
        uid: m.uid,
        kind: m.kind,
        name: m.name,
        partUids: members.map(p => p.uid),
        pivot: center(all),
        axis,
        reach: axis,
        outward: axis,
        span: extent(all, 2),
        length: extent(all, 0),
        limit: Math.max(0, m.limit),
        hinges: 0,
        anchorUid: m.anchor_uid,
        swing: 'slide' as const,
      }]
    }

    const main = members.map(partBox).reduce((best, box) => faceArea(box) > faceArea(best) ? box : best)
    const T = thicknessAxis(main)
    const edges = hingeEdges(main)
    const edge = m.edge && edges.includes(m.edge) ? m.edge : edges[0]!
    const { axis: E, side } = edgeAxis(edge)
    const L = planeAxes(T).find(a => a !== E)!
    const out = center(main)[T] >= fixedCenter[T] ? 1 : -1

    const pivot = center(main)
    pivot[E] = side < 0 ? main.min[E] : main.max[E]
    pivot[T] = out > 0 ? main.max[T] : main.min[T]

    const reach = unit(E, -side)
    const outward = unit(T, out)

    return [{
      uid: m.uid,
      kind: m.kind,
      name: m.name,
      partUids: members.map(p => p.uid),
      pivot,
      axis: cross(reach, outward),
      reach,
      outward,
      span: extent(main, E),
      length: extent(main, L),
      limit: clamp(m.limit, 0, 180),
      hinges: m.hinges,
      anchorUid: m.anchor_uid,
      swing: swing(main, edge),
    }]
  })
}

/** Where the mechanism's parts are at `value` (degrees or millimetres). */
export function transformAt(frame: MechanismFrame, value: number): RigidTransform {
  if (frame.kind === 'slide')
    return { q: [0, 0, 0, 1], t: scale(frame.axis, value) }

  const q = axisAngle(frame.axis, (value * Math.PI) / 180)
  return { q, t: sub(frame.pivot, rotate(q, frame.pivot)) }
}

export function applyTransform(tr: RigidTransform, point: Vec3): Vec3 {
  return add(rotate(tr.q, point), tr.t)
}

/** Every moving part's transform for the given mechanism values. */
export function partTransforms(frames: MechanismFrame[], values: Map<string, number>): Map<string, RigidTransform> {
  const result = new Map<string, RigidTransform>()

  for (const frame of frames) {
    const value = values.get(frame.uid) ?? 0
    if (!value)
      continue
    const tr = transformAt(frame, value)
    for (const uid of frame.partUids)
      result.set(uid, tr)
  }

  return result
}

/** Opening value for a point the user is dragging: angle around the hinge, or distance along the slide. */
export function valueToward(frame: MechanismFrame, point: Vec3, grab: Vec3, startValue: number): number {
  if (frame.kind === 'slide')
    return startValue + dot(sub(point, grab), frame.axis)

  const v = sub(point, frame.pivot)
  let degrees = (Math.atan2(dot(v, frame.outward), dot(v, frame.reach)) * 180) / Math.PI
  // Past the axis on the closed side: treat as wide open rather than jumping back to zero...
  if (degrees < -90)
    degrees += 360

  return degrees
}

// --- Collision -------------------------------------------------------------------------------

interface Obb {
  c: Vec3
  axes: [Vec3, Vec3, Vec3]
  half: Vec3
}

interface Obstacle {
  uid: string
  name: string
  shape: Obb
  /** Mechanism the part belongs to (posed with it), if any. */
  frame: string | null
}

export interface MotionScene {
  frames: MechanismFrame[]
  obstacles: Obstacle[]
  /** Every part at rest. */
  shapes: Map<string, Obb>
  /** The furniture stands on the floor (Y = 0) / hangs on the wall (Z = 0). */
  floor: boolean
  wall: boolean
}

export function createMotionScene(parts: FurniturePart[], mechanisms: ResolvedMechanism[], mounting: Mounting): MotionScene {
  const frames = mechanismFrames(parts, mechanisms)
  const frameOf = new Map(frames.flatMap(f => f.partUids.map(uid => [uid, f.uid] as const)))
  const shapes = new Map(parts.map(p => [p.uid, obbOf(p)]))

  return {
    frames,
    obstacles: parts.map(p => ({ uid: p.uid, name: p.name, shape: shapes.get(p.uid)!, frame: frameOf.get(p.uid) ?? null })),
    shapes,
    floor: true,
    wall: mounting !== 'floor',
  }
}

/** Name of the first thing the mechanism's parts hit at `value`, or null when free. */
export function blockerAt(scene: MotionScene, frameUid: string, value: number, values: Map<string, number>, ignore: Set<string> = new Set()): string | null {
  const frame = scene.frames.find(f => f.uid === frameUid)
  if (!frame)
    return null

  const own = transformAt(frame, value)
  const transforms = new Map(scene.frames.map(f => [f.uid, f.uid === frameUid ? own : transformAt(f, values.get(f.uid) ?? 0)]))

  for (const uid of frame.partUids) {
    const moving = moved(scene.shapes.get(uid)!, own)

    if (scene.floor && !ignore.has('floor') && lowest(moving, 1) < -TOUCH_TOLERANCE_MM)
      return 'o chão'
    if (scene.wall && !ignore.has('wall') && lowest(moving, 2) < -TOUCH_TOLERANCE_MM)
      return 'a parede'

    for (const obstacle of scene.obstacles) {
      if (obstacle.frame === frameUid || ignore.has(obstacle.uid))
        continue

      const tr = obstacle.frame ? transforms.get(obstacle.frame) : undefined
      if (overlaps(moving, moved(obstacle.shape, tr)))
        return `"${obstacle.name}"`
    }
  }

  return null
}

/**
 * Moves a mechanism from `from` toward `to`, clamped to its limits, and stops
 * where its parts first hit another part, the floor or the wall.
 */
export function sweep(scene: MotionScene, frameUid: string, from: number, to: number, values: Map<string, number>): { value: number, blocker: string | null } {
  const frame = scene.frames.find(f => f.uid === frameUid)
  if (!frame)
    return { value: from, blocker: null }

  const target = clamp(to, 0, frame.limit)
  // Overlaps that already exist where the motion starts (a badly placed part) must not lock it...
  const ignore = new Set(scene.obstacles.filter(o => o.frame !== frameUid && blockedBy(scene, frame, from, values, o)).map(o => o.uid))
  const start = transformAt(frame, from)
  const past = (axis: 1 | 2) => frame.partUids.some(uid => lowest(moved(scene.shapes.get(uid)!, start), axis) < -TOUCH_TOLERANCE_MM)
  if (past(1))
    ignore.add('floor')
  if (past(2))
    ignore.add('wall')

  const step = frame.kind === 'hinge' ? 2 : 5
  const steps = Math.ceil(Math.abs(target - from) / step)
  let free = from

  for (let i = 1; i <= steps; i++) {
    const value = i === steps ? target : from + Math.sign(target - from) * step * i
    const blocker = blockerAt(scene, frameUid, value, values, ignore)

    if (blocker) {
      let lo = free
      let hi = value
      for (let k = 0; k < 10; k++) {
        const mid = (lo + hi) / 2
        if (blockerAt(scene, frameUid, mid, values, ignore))
          hi = mid
        else
          lo = mid
      }
      return { value: lo, blocker }
    }
    free = value
  }

  return { value: target, blocker: null }
}

function blockedBy(scene: MotionScene, frame: MechanismFrame, value: number, values: Map<string, number>, obstacle: Obstacle): boolean {
  const own = transformAt(frame, value)
  const other = obstacle.frame ? scene.frames.find(f => f.uid === obstacle.frame) : undefined
  const tr = other ? transformAt(other, values.get(other.uid) ?? 0) : undefined

  return frame.partUids.some(uid => overlaps(moved(scene.shapes.get(uid)!, own), moved(obstacle.shape, tr)))
}

function obbOf(part: FurniturePart): Obb {
  const box = ownBox(part)

  return {
    c: center(box),
    axes: [ownDirection(part, 0), ownDirection(part, 1), ownDirection(part, 2)],
    half: [extent(box, 0) / 2, extent(box, 1) / 2, extent(box, 2) / 2],
  }
}

function moved(shape: Obb, tr?: RigidTransform): Obb {
  if (!tr)
    return shape

  return {
    c: applyTransform(tr, shape.c),
    axes: shape.axes.map(axis => rotate(tr.q, axis)) as Obb['axes'],
    half: shape.half,
  }
}

/** Lowest coordinate of the box along `axis` (Y for the floor, Z for the wall). */
function lowest(obb: Obb, axis: 1 | 2): number {
  return obb.c[axis] - obb.axes.reduce((sum, a, i) => sum + Math.abs(a[axis]) * obb.half[i]!, 0)
}

/** Separating-axis test between two oriented boxes, letting faces within the tolerance touch. */
function overlaps(A: Obb, B: Obb): boolean {
  const T = sub(B.c, A.c)
  const candidates: Vec3[] = [...A.axes, ...B.axes]

  for (const a of A.axes) {
    for (const b of B.axes) {
      const c = cross(a, b)
      const length = Math.hypot(...c)
      if (length > 1e-6)
        candidates.push(scale(c, 1 / length))
    }
  }

  for (const axis of candidates) {
    const ra = A.axes.reduce((sum, a, i) => sum + Math.abs(dot(a, axis)) * A.half[i]!, 0)
    const rb = B.axes.reduce((sum, b, i) => sum + Math.abs(dot(b, axis)) * B.half[i]!, 0)
    if (Math.abs(dot(T, axis)) > ra + rb - TOUCH_TOLERANCE_MM)
      return false
  }

  return true
}

// --- Statics in the current pose ---------------------------------------------------------------

/** Someone leaning on an open door or drawer: the classic tip-over test uses ~22 kg. */
export interface TestLoad {
  frameUid: string
  kg: number
}

export type TipEdge = 'frente' | 'trás' | 'esquerda' | 'direita'

export interface HingeLoad {
  uid: string
  name: string
  hinges: number
  /** Pull trying to rip the outermost hinge plate out, per hinge. */
  pullKgf: number
  capacityKgf: number
  /** Weight each hinge carries. */
  shearKgf: number
  /** Torque gravity puts about the hinge line (what a strut or stay must hold). */
  holdNm: number
  swing: MechanismFrame['swing']
  ok: boolean
}

export interface SlideLoad {
  uid: string
  name: string
  loadKg: number
  ratingKg: number
  ok: boolean
}

export interface PoseStatics {
  weightKg: number
  centerOfMass: Vec3
  /** Free-standing furniture: worst ratio between restoring and tipping moments (below 1 it tips). */
  tipping: { factor: number, edge: TipEdge } | null
  /** Furniture fixed to the wall: pull on the wall fixings. */
  anchorKgf: number | null
  hinges: HingeLoad[]
  slides: SlideLoad[]
  /** Where the test load hangs. */
  load: { name: string, at: Vec3, kg: number } | null
}

/**
 * Statics of the furniture with its doors and drawers where they are now:
 * tipping, hinge pull-out, slide load and the wall fixings. Empty furniture
 * (contents can be taken out) plus the optional test load.
 */
export function poseStatics(
  input: AnalysisInput,
  materials: Map<number, Material>,
  frames: MechanismFrame[],
  values: Map<string, number>,
  testLoad: TestLoad | null,
  settings: AnalysisSettings,
): PoseStatics {
  const ctx = createContext(input, materials, settings)
  const transforms = partTransforms(frames, values)
  const masses: Array<{ kg: number, at: Vec3 }> = []

  for (const part of ctx.parts) {
    const c = center(ownBox(part))
    const tr = transforms.get(part.uid)
    masses.push({ kg: ctx.selfKg.get(part.uid)!, at: tr ? applyTransform(tr, c) : c })
  }

  const loadFrame = testLoad ? frames.find(f => f.uid === testLoad.frameUid) : undefined
  const load = loadFrame && testLoad ? { name: loadFrame.name, at: loadPoint(loadFrame, ctx.boxes, values.get(loadFrame.uid) ?? 0), kg: testLoad.kg } : null
  if (load)
    masses.push({ kg: load.kg, at: load.at })

  const weightKg = masses.reduce((sum, m) => sum + m.kg, 0)
  const centerOfMass = weightKg > 0
    ? [0, 1, 2].map(a => masses.reduce((sum, m) => sum + m.kg * m.at[a]!, 0) / weightKg) as Vec3
    : center(ctx.bounds)

  const moving = new Set(frames.flatMap(f => f.partUids))
  const fixedBoxes = ctx.parts.filter(p => !moving.has(p.uid)).map(p => ctx.boxes.get(p.uid)!)
  const footprint = union(fixedBoxes.filter(b => b.min[1] <= TOUCH_TOLERANCE_MM))
  const fixed = union(fixedBoxes) ?? ctx.bounds

  let tipping: PoseStatics['tipping'] = null
  let anchorKgf: number | null = null

  if (input.mounting === 'floor' && footprint) {
    const edges: Array<[TipEdge, (p: Vec3) => number]> = [
      ['frente', p => footprint.max[2] - p[2]],
      ['trás', p => p[2] - footprint.min[2]],
      ['esquerda', p => p[0] - footprint.min[0]],
      ['direita', p => footprint.max[0] - p[0]],
    ]

    for (const [edge, arm] of edges) {
      const restoring = masses.reduce((sum, m) => sum + m.kg * Math.max(0, arm(m.at)), 0)
      const overturning = masses.reduce((sum, m) => sum + m.kg * Math.max(0, -arm(m.at)), 0)
      const factor = overturning > 0 ? restoring / overturning : Infinity
      if (!tipping || factor < tipping.factor)
        tipping = { factor, edge }
    }
  }
  else if (input.mounting === 'floor_wall' && footprint) {
    // Anti-tip brackets at the top take whatever the weight cannot hold about the front edge...
    const net = masses.reduce((sum, m) => sum + m.kg * (m.at[2] - footprint.max[2]), 0)
    anchorKgf = Math.max(0, net) / Math.max(fixed.max[1], 1)
  }
  else if (input.mounting === 'wall') {
    // Hanging pieces pivot on their bottom edge against the wall; the top fixings pull out...
    const moment = masses.reduce((sum, m) => sum + m.kg * Math.max(0, m.at[2] - fixed.min[2]), 0)
    anchorKgf = moment / Math.max(extent(fixed, 1) * 0.8, 1)
  }

  const hinges = frames.filter(f => f.kind === 'hinge').map((frame) => {
    const value = values.get(frame.uid) ?? 0
    const tr = transformAt(frame, value)
    const forces = frame.partUids.map(uid => ({ kg: ctx.selfKg.get(uid)!, at: applyTransform(tr, center(ctx.boxes.get(uid)!)) }))
    if (load && loadFrame === frame)
      forces.push({ kg: load.kg, at: load.at })

    // Torque of the weights about the pivot (N·mm), split into the part about the hinge line and the rest...
    const torque = forces.reduce<Vec3>((sum, f) => add(sum, cross(sub(f.at, frame.pivot), [0, -f.kg * GRAVITY, 0])), [0, 0, 0])
    const along = dot(torque, frame.axis)
    const across = Math.hypot(...sub(torque, scale(frame.axis, along)))
    const spacing = Math.max(frame.length - 200, 50)
    const total = forces.reduce((sum, f) => sum + f.kg, 0)
    const holding = frame.anchorUid ? ctx.props.get(frame.anchorUid)?.screwHolding ?? 1 : 1
    const pullKgf = across / spacing / GRAVITY
    const capacityKgf = (HINGE_PULL_N * holding) / GRAVITY

    return {
      uid: frame.uid,
      name: frame.name,
      hinges: frame.hinges,
      pullKgf,
      capacityKgf,
      shearKgf: total / Math.max(frame.hinges, 1),
      holdNm: Math.abs(along) / 1000,
      swing: frame.swing,
      ok: pullKgf <= capacityKgf,
    }
  })

  const slides = frames.filter(f => f.kind === 'slide').map((frame) => {
    const own = frame.partUids.reduce((sum, uid) => sum + ctx.selfKg.get(uid)! + ctx.contentKg.get(uid)!, 0)
    const loadKg = own + (load && loadFrame === frame ? load.kg : 0)
    const body = union(frame.partUids.map(uid => ctx.boxes.get(uid)!))
    const ratingKg = capacityOf(ctx, 'slide', { length: body && ctx.standards.hardware.slideFor(extent(body, 2)) })

    return { uid: frame.uid, name: frame.name, loadKg, ratingKg, ok: loadKg <= ratingKg }
  })

  return { weightKg, centerOfMass, tipping, anchorKgf, hinges, slides, load }
}

/** Middle of the free edge of a door, or the top of a drawer front, where someone would lean. */
export function loadPoint(frame: MechanismFrame, boxes: Map<string, Box>, value: number): Vec3 {
  const tr = transformAt(frame, value)

  if (frame.kind === 'hinge')
    return applyTransform(tr, add(frame.pivot, scale(frame.reach, frame.span)))

  const all = union(frame.partUids.map(uid => boxes.get(uid)!))!
  const front: Vec3 = [(all.min[0] + all.max[0]) / 2, all.max[1], frame.axis[2] > 0 ? all.max[2] : all.min[2]]
  return applyTransform(tr, front)
}

// --- Small vector helpers ----------------------------------------------------------------------

function faceArea(box: Box): number {
  const [u, v] = planeAxes(thicknessAxis(box))
  return extent(box, u) * extent(box, v)
}

function unit(axis: number, sign: number): Vec3 {
  const v: Vec3 = [0, 0, 0]
  v[axis] = sign
  return v
}

export function add(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
}

export function sub(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

export function scale(a: Vec3, k: number): Vec3 {
  return [a[0] * k, a[1] * k, a[2] * k]
}

export function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

export function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}

export function axisAngle(axis: Vec3, radians: number): Quat {
  const s = Math.sin(radians / 2)
  return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(radians / 2)]
}

export function rotate(q: Quat, v: Vec3): Vec3 {
  const [x, y, z, w] = q
  // v' = v + 2w(q×v) + 2q×(q×v)
  const u: Vec3 = [x, y, z]
  const t = scale(cross(u, v), 2)
  return add(add(v, scale(t, w)), cross(u, t))
}
