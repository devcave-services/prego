import type { PieceTraits, Spot } from './anchors'
import type { BuildRequest } from '@/api/BuildClient'
import type { Box, Vec3 } from '@/engine/types'
import type { Assembly, Build, FurniturePart, JointOverride, Mechanism } from '@/types'
import { isBuilt } from '@/api/BuildClient'
import { partBox, union } from '@/engine/geometry'
import { PlacementError, spotsFor } from './anchors'
import { FurnitureSpace } from './FurnitureSpace'
import { numberedAfter } from './numbering'

/** New parts where they go in the furniture, and how far the ones already there have to move. */
export interface PlacedPiece {
  parts: FurniturePart[]
  mechanisms: Mechanism[]
  /** Joints of the new parts that aren't fastened the usual way. */
  overrides: JointOverride[]
  /** The furniture goes up, e.g. to stand on new legs. */
  lifted: number
  /** The furniture comes forward, e.g. to leave room for a back. */
  shifted: number
}

/** Builds each order; the API does it, since the pieces' recipes and the materials are there. */
export type Builder = (orders: BuildRequest[]) => Promise<Build[]>

/** Puts pieces of the palette in a furniture: finds where they go and has them built to that size. */
export class PiecePlacer {
  private readonly build: Builder

  constructor(build: Builder) {
    this.build = build
  }

  /** Throws a `PlacementError` when there's no place for it or no material to make it. */
  async place(piece: PieceTraits & { id: number }, parts: FurniturePart[], order: Partial<BuildRequest> = {}): Promise<PlacedPiece> {
    const spots = spotsFor(piece, new FurnitureSpace(parts))
    const builds = await this.build(spots.map(spot => ({ ...order, ...orderFor(spot), piece_id: piece.id })))
    const placed = spots.map((spot, i) => settle(spot, builds[i]!))

    return makeRoom({
      parts: numberedAfter(parts, placed.flatMap(a => a.parts)),
      mechanisms: placed.flatMap(a => a.mechanisms),
      overrides: placed.flatMap(a => a.joint_overrides),
    })
  }
}

export function orderFor({ size: [width_mm, height_mm, depth_mm], params = {}, hostUid = undefined }: Spot): BuildRequest {
  return { width_mm: atLeastOne(width_mm), height_mm: atLeastOne(height_mm), depth_mm: atLeastOne(depth_mm), params, host_uid: hostUid ?? null }
}

/** What was built, moved from the origin to its spot. */
function settle(spot: Spot, build: Build): Assembly {
  if (!isBuilt(build))
    throw new PlacementError(build.error)

  const offset = spot.at(boundsOf(build.parts))

  return { ...build, parts: build.parts.map(part => moved(part, offset)) }
}

/** Nothing goes under the floor or into the wall: the furniture moves away from them instead. */
function makeRoom(placed: Omit<PlacedPiece, 'lifted' | 'shifted'>): PlacedPiece {
  const { min } = boundsOf(placed.parts)
  const [lifted, shifted] = [Math.max(0, -min[1]), Math.max(0, -min[2])]

  return { ...placed, parts: placed.parts.map(part => moved(part, [0, lifted, shifted])), lifted, shifted }
}

function boundsOf(parts: FurniturePart[]): Box {
  return union(parts.map(partBox)) ?? { min: [0, 0, 0], max: [0, 0, 0] }
}

function moved(part: FurniturePart, [x, y, z]: Vec3): FurniturePart {
  return { ...part, x_mm: round(part.x_mm + x), y_mm: round(part.y_mm + y), z_mm: round(part.z_mm + z) }
}

function atLeastOne(size: number): number {
  return Math.max(1, round(size))
}

function round(value: number): number {
  return Math.round(value * 10) / 10
}
