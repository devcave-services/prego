import type { FurnitureDocument, ModuleParts } from '@/domain/furniture'
import type { Box } from '@/engine/types'
import type { FasteningSettings, FurniturePart, LoadProfile, ModuleSection, Mounting, PartModule } from '@/types'
import { jointKey } from '@/domain/furniture'
import { numberedName, overlaps } from '@/domain/pieces'
import { clusters, CONTACT_TOLERANCE_MM, findContacts, partBox, thicknessAxis, union } from '@/engine/geometry'
import { uid } from '@/lib/format'

/** Where the tops of wall cabinets line up, over a counter: 1400 mm clear below a 700 mm one. */
const HANGING_TOP_MM = 2100
/** Least room between what stands on the floor and what hangs above it. */
const CLEAR_ABOVE_MM = 400
const TALL_MM = 1200

/** A module ready to go into a furniture: one of the catalogue, or made to another size. */
export interface InsertableModule extends ModuleParts {
  name: string
  section: ModuleSection
  mounting: Mounting
  load_profile: LoadProfile
  fastening?: FasteningSettings
}

/**
 * Puts a module in the furniture where it would go in the room: the next free
 * spot along the wall, on the floor or lined up with the other wall cabinets.
 * In an empty furniture it brings its mounting, load and fastening.
 */
export function insertModule(doc: FurnitureDocument, module: InsertableModule): FurniturePart[] {
  const { data } = doc
  const size = union(module.parts.map(partBox))
  if (!size)
    return []
  const tag: PartModule = { uid: uid(), name: numberedName(module.name, data.parts.flatMap(p => p.module?.name ?? [])) }

  if (!data.parts.length) {
    data.mounting = module.mounting
    data.load_profile = module.load_profile
    if (module.fastening)
      data.fastening = { ...module.fastening }

    return doc.addModule(module, [-size.min[0], -size.min[1], -size.min[2]], tag)
  }

  const hangs = module.section === 'wall'
  // Wall furniture is drawn from Y = 0: it goes up to its real height before something stands under it...
  if (!hangs && data.mounting === 'wall')
    doc.shiftAll({ y: Math.max(0, HANGING_TOP_MM - top(data.parts)) })

  const boxes = data.parts.map(partBox)
  const all = union(boxes)!
  const [width, height, depth] = [0, 1, 2].map(a => size.max[a]! - size.min[a]!) as [number, number, number]
  const y = hangs ? hangingHeight(boxes, height, data.mounting) : 0
  const x = freeSpot(boxes, { min: [all.min[0], y, all.min[2]], max: [all.min[0] + width, y + height, all.min[2] + depth] })

  if (hangs ? data.mounting === 'floor' : data.mounting === 'wall' || (data.mounting === 'floor' && (module.mounting === 'floor_wall' && height > TALL_MM)))
    data.mounting = 'floor_wall'

  const added = doc.addModule(module, [x - size.min[0], y - size.min[1], all.min[2] - size.min[2]], tag)
  joinNeighbours(doc, added)

  return added
}

/** Cabinets side by side are bolted through both sides; whatever else meets there (backs, shelves, panels) holds nothing. */
function joinNeighbours({ data }: FurnitureDocument, added: FurniturePart[]): void {
  const isNew = new Set(added.map(p => p.uid))

  for (const { a, b, axis } of findContacts(data.parts).contacts) {
    if (axis !== 0 || isNew.has(a.uid) === isNew.has(b.uid))
      continue
    data.joint_overrides.push({ key: jointKey(a.uid, b.uid), method: isSide(a) && isSide(b) ? 'bolts' : 'none', count: null, diameter_mm: null, length_mm: null })
  }
}

function isSide(part: FurniturePart): boolean {
  return part.role === 'structure' && thicknessAxis(partBox(part)) === 0
}

/** Lines up the top with the wall cabinets already there, clear of what stands below. */
function hangingHeight(boxes: Box[], height: number, mounting: Mounting): number {
  const groups = clusters(boxes).map(group => union(group.map(i => boxes[i]!))!)
  const hanging = mounting === 'wall' ? groups : groups.filter(g => g.min[1] > CONTACT_TOLERANCE_MM)
  if (hanging.length)
    return Math.max(0, Math.max(...hanging.map(g => g.max[1])) - height)

  const low = groups.filter(g => g.max[1] <= TALL_MM)
  const above = low.length ? Math.max(...low.map(g => g.max[1])) + CLEAR_ABOVE_MM : 0

  return Math.max(above, HANGING_TOP_MM - height)
}

/** The first X, from the left, where the box overlaps nothing. */
function freeSpot(boxes: Box[], wanted: Box): number {
  const width = wanted.max[0] - wanted.min[0]
  let x = wanted.min[0]
  for (;;) {
    const box: Box = { min: [x, wanted.min[1], wanted.min[2]], max: [x + width, wanted.max[1], wanted.max[2]] }
    const inTheWay = boxes.filter(b => overlaps(b, box))
    if (!inTheWay.length)
      return x
    x = Math.max(...inTheWay.map(b => b.max[0]))
  }
}

/** The module these parts came with, for a part added to it; null when they aren't all of the same one. */
export function sharedModule(parts: FurniturePart[]): PartModule | null {
  const first = parts[0]?.module ?? null

  return first && parts.every(p => p.module?.uid === first.uid) ? first : null
}

function top(parts: FurniturePart[]): number {
  return Math.max(...parts.map(p => p.y_mm + p.height_mm))
}
