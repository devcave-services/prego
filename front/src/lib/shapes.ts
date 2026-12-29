import type { Face } from '@/engine/solid'
import type { FurniturePart, HingeEdge, Material, Mechanism } from '@/types'
import { DRAWER_ROLES } from '@/engine/context'
import { partBox } from '@/engine/geometry'
import { isTilted } from '@/engine/rotation'
import { dot, PartSolid } from '@/engine/solid'

/**
 * Line drawings of pieces and modules, for the icons of the palette: the front
 * is flat to the viewer and the depth goes up and to the right.
 */

/** `ghost` is the furniture around what is being shown. */
export type ShapeTone = 'piece' | 'panel' | 'front' | 'glass' | 'ghost'

export interface ShapeBox {
  /** Minimum corner and size, in mm: X right, Y up, Z towards the viewer. */
  at: [number, number, number]
  size: [number, number, number]
  tone: ShapeTone
  /** Side of the front where the handle goes. */
  handle?: 'left' | 'right' | 'top' | 'bottom' | 'middle'
  /** What a tilted part really looks like inside its box. */
  faces?: Face[]
}

export interface ShapeFace {
  /** SVG path. */
  d: string
  tone: ShapeTone
  side: 'front' | 'top' | 'right' | 'handle'
}

export interface Shape {
  viewBox: string
  faces: ShapeFace[]
}

/** How far a millimetre of depth goes, to the right and up. */
const DEPTH_X = 0.34
const DEPTH_Y = 0.26
const TOUCH_MM = 0.5
/** The drawing is scaled to this many units, so strokes look alike in all of them. */
const DRAWING_UNITS = 100

export function drawShape(all: ShapeBox[]): Shape {
  const boxes = thinnedOut(all)
  const deepest = Math.max(...boxes.map(b => b.at[2] + b.size[2]))
  const project = (x: number, y: number, z: number): [number, number] => [x + (deepest - z) * DEPTH_X, -y - (deepest - z) * DEPTH_Y]

  const corners = boxes.flatMap(({ at: [x, y, z], size: [w, h, d] }) => [project(x, y, z + d), project(x + w, y + h, z)])
  const [left, top] = [Math.min(...corners.map(c => c[0])), Math.min(...corners.map(c => c[1]))]
  const [width, height] = [Math.max(...corners.map(c => c[0])) - left, Math.max(...corners.map(c => c[1])) - top]
  const scale = DRAWING_UNITS / Math.max(width, height, 1)
  const path = (points: Array<[number, number, number]>, close = true) =>
    `M${points.map(p => project(...p)).map(([x, y]) => `${round((x - left) * scale)} ${round((y - top) * scale)}`).join('L')}${close ? 'Z' : ''}`

  const faces = backToFront(boxes).flatMap((box): ShapeFace[] => {
    if (box.faces)
      return tiltedFaces(box.faces).map(({ corners, side }) => ({ side, tone: box.tone, d: path(corners) }))

    const { at: [x, y, z], size: [w, h, d], tone, handle } = box
    const [x1, y1, z1] = [x + w, y + h, z + d]
    const drawn: ShapeFace[] = [
      { side: 'top', tone, d: path([[x, y1, z1], [x1, y1, z1], [x1, y1, z], [x, y1, z]]) },
      { side: 'right', tone, d: path([[x1, y, z1], [x1, y1, z1], [x1, y1, z], [x1, y, z]]) },
      { side: 'front', tone, d: path([[x, y, z1], [x1, y, z1], [x1, y1, z1], [x, y1, z1]]) },
    ]
    if (handle)
      drawn.push({ side: 'handle', tone, d: path(handleLine(box, handle), false) })

    return drawn
  })

  return {
    viewBox: `${round((width * scale - DRAWING_UNITS) / 2 - 3)} ${round((height * scale - DRAWING_UNITS) / 2 - 3)} ${DRAWING_UNITS + 6} ${DRAWING_UNITS + 6}`,
    faces,
  }
}

/** The faces of a tilted part that look at the viewer. */
function tiltedFaces(faces: Face[]): Array<Pick<Face, 'corners'> & { side: ShapeFace['side'] }> {
  return faces.filter(f => dot(f.plane.normal, [DEPTH_X, DEPTH_Y, 1]) > 1e-3).map(({ plane: { normal: [x, y, z] }, corners }) => ({
    corners,
    side: z >= Math.max(x, y) ? 'front' : y >= x ? 'top' : 'right',
  }))
}

function handleLine({ at: [x, y, z], size: [w, h, d] }: ShapeBox, side: NonNullable<ShapeBox['handle']>): Array<[number, number, number]> {
  const inset = Math.min(110, w * 0.16, h * 0.3)
  const length = side === 'left' || side === 'right' ? Math.min(150, h * 0.35) : Math.min(180, w * 0.35)
  const [cx, cy, front] = [x + w / 2, y + h / 2, z + d]
  if (side === 'left' || side === 'right') {
    const at = side === 'left' ? x + inset : x + w - inset
    return [[at, cy - length / 2, front], [at, cy + length / 2, front]]
  }
  const at = side === 'top' ? y + h - inset : side === 'bottom' ? y + inset : cy
  return [[cx - length / 2, at, front], [cx + length / 2, at, front]]
}

/** Slats closer than this (in drawing units) would run together into a blot. */
const LEAST_PITCH = 6

/** Draws fewer, wider slats where a row of equal ones is too fine to be told apart. */
function thinnedOut(boxes: ShapeBox[]): ShapeBox[] {
  const span = (axis: number) => Math.max(...boxes.map(b => b.at[axis]! + b.size[axis]!)) - Math.min(...boxes.map(b => b.at[axis]!))
  const scale = DRAWING_UNITS / Math.max(span(0) + span(2) * DEPTH_X, span(1) + span(2) * DEPTH_Y, 1)

  return ([[0, 1], [1, 1], [2, DEPTH_Y]] as const).reduce((rest, [axis, foreshortened]) => {
    const rows = new Map<string, ShapeBox[]>()
    for (const box of rest) {
      const key = JSON.stringify([box.size, box.at.filter((_, i) => i !== axis), box.tone, box.handle])
      rows.set(key, [...(rows.get(key) ?? []), box])
    }

    return [...rows.values()].flatMap((row) => {
      const sorted = row.sort((a, b) => a.at[axis] - b.at[axis])
      const [first, last] = [sorted[0]!, sorted.at(-1)!]
      const length = last.at[axis] + last.size[axis] - first.at[axis]
      const count = Math.max(2, Math.floor(length * foreshortened * scale / LEAST_PITCH))
      if (row.length < 4 || row.length <= count)
        return row

      const pitch = length / (count - 0.4)
      return Array.from({ length: count }, (_, i): ShapeBox => ({
        ...first,
        at: first.at.map((v, a) => (a === axis ? v + pitch * i : v)) as ShapeBox['at'],
        size: first.size.map((v, a) => (a === axis ? pitch * 0.6 : v)) as ShapeBox['size'],
      }))
    })
  }, boxes)
}

/** Orders the boxes so each one is painted after whatever it can cover. */
function backToFront(boxes: ShapeBox[]): ShapeBox[] {
  const waiting = new Set(boxes)
  const ordered: ShapeBox[] = []
  while (waiting.size) {
    const rest = [...waiting]
    // Boxes in a ring (each partly over the next) have no right order: any of them will do...
    const next = rest.find(box => !rest.some(other => other !== box && covers(box, other))) ?? rest[0]!
    waiting.delete(next)
    ordered.push(next)
  }

  return ordered
}

/** Whether `a` may hide part of `b`: the viewer is in front, above and to the right. */
function covers(a: ShapeBox, b: ShapeBox): boolean {
  const beyond = (one: ShapeBox, other: ShapeBox) => [0, 1, 2].some(axis => one.at[axis]! >= other.at[axis]! + other.size[axis]! - TOUCH_MM)

  return beyond(a, b) && !beyond(b, a)
}

function round(value: number): number {
  return Math.round(value * 10) / 10
}

/** Glass in the made-up materials the API sketches with. */
const SKETCHED_GLASS_ID = -1

/** What the drawings of parts take from a furniture, a module or a piece. */
export interface Drawable {
  parts: FurniturePart[]
  mechanisms: Mechanism[]
}

export function boxOf(part: FurniturePart, tone: ShapeTone, handle?: ShapeBox['handle']): ShapeBox {
  const { min, max } = partBox(part)
  const tilted = isTilted(part) ? { faces: new PartSolid(part).faces } : {}

  return { at: min, size: max.map((value, a) => value - min[a]!) as ShapeBox['size'], tone, handle, ...tilted }
}

/** A module as it looks closed, drawn from its parts; null without any. */
export function moduleShape({ parts, mechanisms }: Drawable, materials: Map<number, Material>): Shape | null {
  if (!parts.length)
    return null

  const hidden = insideDrawers({ parts, mechanisms })
  const handles = handlesOf({ parts, mechanisms })
  const tone = (part: FurniturePart) => (isGlass(part, materials) ? 'glass' : isFront(part) ? 'front' : 'panel')

  return drawShape(parts.filter(p => !hidden.has(p.uid)).map(part => boxOf(part, tone(part), handles.get(part.uid))))
}

export function isGlass({ material_id }: FurniturePart, materials: Map<number, Material> = new Map()): boolean {
  return material_id === SKETCHED_GLASS_ID || materials.get(material_id)?.family === 'glass'
}

/** One per door or drawer, on the part that faces the user. */
export function handlesOf({ parts, mechanisms }: Drawable): Map<string, ShapeBox['handle']> {
  return new Map(mechanisms.flatMap((m) => {
    const [front] = parts.filter(p => m.part_uids.includes(p.uid) && isFront(p)).sort((a, b) => b.z_mm + b.depth_mm - a.z_mm - a.depth_mm)
    return front ? [[front.uid, m.kind === 'slide' ? 'middle' : OPPOSITE[m.edge ?? 'left']] as const] : []
  }))
}

const OPPOSITE: Partial<Record<HingeEdge, ShapeBox['handle']>> = { left: 'right', right: 'left', top: 'bottom', bottom: 'top' }

/** The box of a closed drawer, out of sight behind its front. */
function insideDrawers({ parts, mechanisms }: Drawable): Set<string> {
  return new Set(mechanisms.filter(m => m.kind === 'slide').flatMap((m) => {
    const members = parts.filter(p => m.part_uids.includes(p.uid))
    const front = Math.max(...members.map(p => p.z_mm + p.depth_mm))

    return members.filter(p => p.z_mm + p.depth_mm < front - TOUCH_MM).map(p => p.uid)
  }))
}

function isFront(part: FurniturePart): boolean {
  return (part.role === 'door' || DRAWER_ROLES.includes(part.role)) && part.depth_mm <= Math.min(part.width_mm, part.height_mm)
}
