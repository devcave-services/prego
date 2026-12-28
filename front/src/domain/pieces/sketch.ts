import type { PieceTraits } from './anchors'
import type { PiecePlacer } from './PiecePlacer'
import type { Shape } from '@/lib/shapes'
import type { FurniturePart, TemplatePlacement } from '@/types'
import { makePart } from '@/lib/parts'
import { boxOf, drawShape, handlesOf, isGlass } from '@/lib/shapes'
import { PlacementError } from './anchors'

/** Boards of the sample furniture are thicker than real ones, or they'd be hairlines in an icon. */
const BOARD = 45
const [WIDTH, HEIGHT, DEPTH] = [600, 640, 420]
const PULLED_OUT_MM = 230

const SAMPLE = {
  left: board(BOARD, HEIGHT, 0, 0),
  right: board(BOARD, HEIGHT, WIDTH - BOARD, 0),
  bottom: board(WIDTH - BOARD * 2, BOARD, BOARD, 0),
  top: board(WIDTH - BOARD * 2, BOARD, BOARD, HEIGHT - BOARD),
  /** Across the whole width, with no sides under it. */
  table: board(WIDTH, BOARD, 0, HEIGHT - BOARD),
}

type SamplePart = keyof typeof SAMPLE

/** The furniture a piece is shown on, without the part it stands for; a whole cabinet for the others. */
const AROUND: Partial<Record<TemplatePlacement, SamplePart[]>> = {
  side: ['left', 'bottom', 'top'],
  bottom: ['left', 'right', 'top'],
  horizontal: ['left', 'right', 'bottom'],
  bay: ['left', 'right', 'bottom'],
  frame: ['table'],
  // On their own...
  free: [],
  facing: [],
}

/** The piece where it goes in a sample cabinet, put there the same way as in the furniture; null when it can't be shown. */
export async function sketchPiece(piece: PieceTraits & { id: number }, placer: PiecePlacer): Promise<Shape | null> {
  const around = (AROUND[piece.placement] ?? ['left', 'right', 'bottom', 'top']).map(name => SAMPLE[name])
  try {
    // Its own sizes would make it look unlike the others, and the API leaves them out too...
    const placed = await placer.place({ ...piece, width_mm: null }, around, { sketch: true })
    const handles = handlesOf(placed)
    const slides = new Set(placed.mechanisms.filter(m => m.kind === 'slide').flatMap(m => m.part_uids))
    const pulled = (part: FurniturePart) => (slides.has(part.uid) ? { ...part, z_mm: part.z_mm + PULLED_OUT_MM } : part)

    return drawShape([
      ...around.map(part => boxOf({ ...part, y_mm: part.y_mm + placed.lifted, z_mm: part.z_mm + placed.shifted }, 'ghost')),
      ...placed.parts.map(part => boxOf(pulled(part), isGlass(part) ? 'glass' : 'piece', handles.get(part.uid))),
    ])
  }
  catch (error) {
    if (error instanceof PlacementError)
      return null
    throw error
  }
}

function board(width: number, height: number, x: number, y: number): FurniturePart {
  return makePart({ name: 'Peça', material_id: 0, width_mm: width, height_mm: height, depth_mm: DEPTH, x_mm: x, y_mm: y, z_mm: 0 })
}
