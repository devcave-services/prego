import type { FurnitureSpace } from './FurnitureSpace'
import type { Box, Vec3 } from '@/engine/types'
import type { PartTemplate, TemplatePlacement } from '@/types'
import { CONTACT_TOLERANCE_MM, extent, facingAxis, partBox, thicknessAxis } from '@/engine/geometry'
import { isTilted } from '@/engine/rotation'
import { FIRST_SIZE_MM } from './FurnitureSpace'

/** The piece can't go in the furniture as it is; the message tells the user what to do. */
export class PlacementError extends Error {}

/** What matters of a piece to find its place. */
export type PieceTraits = Pick<PartTemplate, 'placement' | 'category' | 'role' | 'width_mm' | 'height_mm' | 'hinge_edge' | 'recipe'>

/** A place for a piece: the space it fills and where that is. */
export interface Spot {
  size: Vec3
  params?: Record<string, number>
  /** The part it goes on. */
  hostUid?: string
  /** Where the corner of the space goes, once it's known how big the piece came out. */
  at: (built: Box) => Vec3
}

/** Finds where in a furniture one kind of piece goes. */
interface Anchor {
  spots: (space: FurnitureSpace, piece: PieceTraits) => Spot[]
}

const TABLE_HEIGHT_MM = 720
const PLINTH_MM = 100
const LOOSE_PANEL_MM: Vec3 = [400, 300, 300]
const COUNTER_MM: Vec3 = [1200, 720, 600]
const FACING_MM: Vec3 = [900, 1200, 300]
const LEAST_FACING_MM = 200
/** Wider than this, a cabinet gets a pair of doors. */
const SINGLE_DOOR_MM = 600

const NEEDS_SIDES = 'Adicione duas laterais antes: esta peça vai entre elas.'

/** To the right of the furniture, or where its missing left side goes. */
class SideAnchor implements Anchor {
  spots(space: FurnitureSpace): Spot[] {
    const { min, max } = space.outline
    const missesLeft = space.hasSideAt('max', max[0]) && !space.hasSideAt('min', min[0])
    const x = (width: number) => {
      if (space.isEmpty)
        return 0
      if (space.isSingleUpright)
        return min[0] + FIRST_SIZE_MM[0] - width

      return missesLeft ? min[0] - width : max[0]
    }

    return [{ size: space.size, at: built => [x(extent(built, 0)), min[1], min[2]] }]
  }
}

/** In the middle of the bay. */
class DividerAnchor implements Anchor {
  spots(space: FurnitureSpace): Spot[] {
    const room = space.bay ?? { min: space.outline.min, max: space.outline.min.map((v, axis) => v + space.size[axis]!) as Vec3 }

    return [{ size: sizeOf(room), at: built => [Math.round((room.min[0] + room.max[0] - extent(built, 0)) / 2), room.min[1], room.min[2]] }]
  }
}

/** On top of everything. */
class TopAnchor implements Anchor {
  spots(space: FurnitureSpace): Spot[] {
    return [{ size: space.size, at: () => onTopOf(space) }]
  }
}

/** On top too, but in a size of its own. */
class LooseAnchor implements Anchor {
  spots(space: FurnitureSpace): Spot[] {
    return [{ size: LOOSE_PANEL_MM, at: () => onTopOf(space) }]
  }
}

/** Halfway up the tallest gap. */
class ShelfAnchor implements Anchor {
  spots(space: FurnitureSpace): Spot[] {
    if (space.isEmpty)
      return [{ size: FIRST_SIZE_MM, at: () => [0, 0, 0] }]

    const { gap } = space
    const middle = (built: Box, axis: 0 | 1) => (gap.min[axis] + gap.max[axis] - extent(built, axis)) / 2

    return [{ size: sizeOf(gap), at: built => [Math.max(gap.min[0], middle(built, 0)), Math.round(middle(built, 1)), gap.min[2]] }]
  }
}

/** Behind everything. */
class BackAnchor implements Anchor {
  spots(space: FurnitureSpace): Spot[] {
    const { min } = space.outline
    return [{ size: space.size, at: built => [min[0], min[1], min[2] - extent(built, 2)] }]
  }
}

/** Over the front, or over half of it for the doors of a wide cabinet. */
class FrontAnchor implements Anchor {
  spots(space: FurnitureSpace, piece: PieceTraits): Spot[] {
    const { min, max } = space.outline
    const [width, height, depth] = space.size
    if (!this.comesInPairs(width, piece))
      return [{ size: [width, height, depth], at: () => [min[0], min[1], max[2]] }]

    const half = width / 2
    const leftIsTaken = space.parts.some(p => p.role === 'door' && facingAxis(p) === 2 && p.x_mm < min[0] + half - 1)

    return [{
      size: [half, height, depth],
      params: leftIsTaken ? { beside_left: 1 } : { beside_right: 1 },
      at: () => [leftIsTaken ? min[0] + half : min[0], min[1], max[2]],
    }]
  }

  /** Doors that open sideways and have no width of their own; a piece with a recipe takes the whole front. */
  private comesInPairs(width: number, piece: PieceTraits): boolean {
    const sideways = piece.hinge_edge !== 'top' && piece.hinge_edge !== 'bottom'
    return width > SINGLE_DOOR_MM && piece.role === 'door' && !piece.recipe && piece.width_mm === null && sideways
  }
}

/** Between the sides when nothing closes the bottom yet, else under everything. */
class BottomAnchor implements Anchor {
  spots(space: FurnitureSpace): Spot[] {
    if (space.isEmpty)
      return [{ size: FIRST_SIZE_MM, at: () => [0, 0, 0] }]

    const { min, max } = space.outline
    if (space.isSingleUpright) {
      // The other side will be as thick as this one...
      const width = FIRST_SIZE_MM[0] - extent(space.outline, 0) * 2
      return [{ size: [width, space.size[1], extent(space.outline, 2)], at: () => [max[0], min[1], min[2]] }]
    }

    const { bay } = space
    if (bay && !space.hasBase)
      return [{ size: sizeOf(bay), at: () => [bay.min[0], min[1], bay.min[2]] }]

    const { carcass } = space
    return [{
      size: [extent(space.outline, 0), space.size[1], extent(carcass.outline, 2)],
      at: built => [min[0], min[1] - extent(built, 1), carcass.outline.min[2]],
    }]
  }
}

/** Fills the space between the sides, from the base to the top. */
class BayAnchor implements Anchor {
  spots(space: FurnitureSpace): Spot[] {
    const { bay } = space
    if (!bay)
      throw new PlacementError(NEEDS_SIDES)

    return [{ size: sizeOf(bay), at: () => bay.min }]
  }
}

/** Fills the tallest gap between the sides. */
class GapAnchor implements Anchor {
  spots(space: FurnitureSpace): Spot[] {
    if (!space.isCarcass)
      throw new PlacementError(NEEDS_SIDES)

    const { gap } = space
    return [{ size: sizeOf(gap), at: () => gap.min }]
  }
}

/** In the room under a furniture that floats, or below one that stands on the floor. */
class UnderAnchor implements Anchor {
  spots(space: FurnitureSpace, piece: PieceTraits): Spot[] {
    const own = piece.height_mm ?? PLINTH_MM
    if (space.isEmpty) {
      // Legs with nothing on them yet are for a table...
      const height = piece.category === 'support' ? TABLE_HEIGHT_MM : own
      return [{ size: [COUNTER_MM[0], height, COUNTER_MM[2]], at: () => [0, 0, 0] }]
    }

    const { outline } = space.standing.carcass
    const floats = outline.min[1] > CONTACT_TOLERANCE_MM

    return [{
      size: [extent(outline, 0), floats ? outline.min[1] : own, extent(outline, 2)],
      at: built => [outline.min[0], outline.min[1] - extent(built, 1), outline.min[2]],
    }]
  }
}

/** On each run of low cabinets. */
class CounterAnchor implements Anchor {
  spots(space: FurnitureSpace): Spot[] {
    if (space.isEmpty)
      return [{ size: COUNTER_MM, at: () => [0, 0, 0] }]

    return space.counters.map(run => ({ size: sizeOf(run), at: () => [run.min[0], run.max[1], run.min[2]] }))
  }
}

/** On the largest panel that faces the front, or on a new one beside the furniture. */
class FacingAnchor implements Anchor {
  spots(space: FurnitureSpace): Spot[] {
    const host = space.facingPanel(LEAST_FACING_MM)
    if (host)
      return [{ size: [host.width_mm, host.height_mm, FACING_MM[2]], hostUid: host.uid, at: () => [host.x_mm, host.y_mm, host.z_mm + host.depth_mm] }]

    const { min, max } = space.outline
    const height = space.isEmpty ? FACING_MM[1] : space.size[1]
    return [{ size: [FACING_MM[0], height, FACING_MM[2]], at: () => [max[0], min[1], min[2]] }]
  }
}

/** Right under the highest panel, between the legs when there are any. */
class FrameAnchor implements Anchor {
  spots(space: FurnitureSpace): Spot[] {
    const { min } = space.outline
    const boxes = space.parts.filter(p => !isTilted(p)).map(partBox)
    const panels = boxes.filter(box => isThin(box) && thicknessAxis(box) === 1)
    const legs = boxes.some(box => !isThin(box) && extent(box, 1) > Math.max(extent(box, 0), extent(box, 2)) && box.min[0] <= min[0] + CONTACT_TOLERANCE_MM)
    const height = panels.length ? Math.max(...panels.map(box => box.min[1])) - min[1] : space.size[1]

    return [{ size: [space.size[0], height, space.size[2]], params: { legs: legs ? 1 : 0 }, at: () => min }]
  }
}

const anchors: Record<TemplatePlacement, Anchor> = {
  side: new SideAnchor(),
  divider: new DividerAnchor(),
  horizontal: new TopAnchor(),
  shelf: new ShelfAnchor(),
  back: new BackAnchor(),
  front: new FrontAnchor(),
  bottom: new BottomAnchor(),
  bay: new BayAnchor(),
  gap: new GapAnchor(),
  under: new UnderAnchor(),
  counter: new CounterAnchor(),
  facing: new FacingAnchor(),
  frame: new FrameAnchor(),
  free: new LooseAnchor(),
}

/** Where a piece goes in the furniture; a counter may go in several places. Throws a `PlacementError` when it fits nowhere. */
export function spotsFor(piece: PieceTraits, space: FurnitureSpace): Spot[] {
  return anchors[piece.placement].spots(space, piece)
}

function onTopOf({ isEmpty, outline: { min, max } }: FurnitureSpace): Vec3 {
  return [min[0], isEmpty ? 0 : max[1], min[2]]
}

function sizeOf(box: Box): Vec3 {
  return [extent(box, 0), extent(box, 1), extent(box, 2)]
}

/** A panel, not a leg or a tube. */
function isThin(box: Box): boolean {
  const [thin, wide] = sizeOf(box).sort((a, b) => a - b)
  return wide! > thin! * 3
}
