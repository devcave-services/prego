import type { FurniturePart } from '@/types'
import type { Context } from './context'
import type { Axis, Box, Check, CheckFix, FaceShift } from './types'
import { formatNumber } from '@/lib/format'
import { DRAWER_ROLES, isMoving } from './context'
import { CONTACT_TOLERANCE_MM, overlapOn, union } from './geometry'
import { isTilted } from './rotation'
import { RULES } from './rules'

/** An upright panel that opens: a door, or the front of a drawer, with the parts that move along with it. */
export interface Front {
  part: FurniturePart
  members: Set<string>
}

/** The front's plane: across and up. */
const IN_PLANE: Axis[] = [0, 1]
const SIDE_LABELS = { '0:-1': 'à esquerda', '0:1': 'à direita', '1:-1': 'embaixo', '1:1': 'em cima' } as const

/**
 * Doors and drawer fronts need room to open: beside each other and any part in
 * their plane, and inside the furniture's outline when they cover its front (so
 * two pieces of furniture can stand side by side).
 */
export function checkGaps(ctx: Context, fronts: Front[]): Check[] {
  const carcass = union(ctx.parts.filter(p => !isMoving(ctx, p)).map(p => ctx.boxes.get(p.uid)!))
  const byUid = new Map(fronts.map(f => [f.part.uid, f]))
  const seen = new Set<string>()
  const checks: Check[] = []

  for (const front of fronts) {
    seen.add(front.part.uid)

    for (const other of ctx.parts) {
      if (seen.has(other.uid) || front.members.has(other.uid))
        continue
      const check = besideCheck(ctx, front, other, byUid.has(other.uid))
      if (check)
        checks.push(check)
    }

    const edge = carcass && outlineCheck(ctx, front, carcass)
    if (edge)
      checks.push(edge)
  }

  return checks
}

function besideCheck(ctx: Context, front: Front, other: FurniturePart, otherOpens: boolean): Check | null {
  // The gap to something at an angle isn't the one between their boxes...
  if (isTilted(front.part) || isTilted(other))
    return null

  const a = ctx.boxes.get(front.part.uid)!
  const b = ctx.boxes.get(other.uid)!
  if (overlapOn(a, b, 2) <= CONTACT_TOLERANCE_MM)
    return null

  const axis = IN_PLANE.find(i => overlapOn(a, b, i) <= CONTACT_TOLERANCE_MM)
  if (axis === undefined || overlapOn(a, b, axis === 0 ? 1 : 0) <= CONTACT_TOLERANCE_MM)
    return null

  const gap = Math.max(0, -overlapOn(a, b, axis))
  const missing = ctx.gaps.door - gap
  if (missing <= RULES.gap_tolerance_mm)
    return null

  const side = b.min[axis] + b.max[axis] > a.min[axis] + a.max[axis] ? 1 : -1
  // Two fronts give up half each; a fixed neighbour stays where it is...
  const shifts: FaceShift[] = otherOpens
    ? [inward(front.part, axis, side, missing / 2), inward(other, axis, side === 1 ? -1 : 1, missing / 2)]
    : [inward(front.part, axis, side, missing)]

  return {
    id: `gap:${front.part.uid}|${other.uid}`,
    level: 'warning',
    code: 'door_gap',
    title: DRAWER_ROLES.includes(front.part.role) ? 'Frente sem folga' : 'Porta sem folga',
    message: `"${front.part.name}" está a ${formatNumber(gap, 1)} mm de "${other.name}"; precisa de ${formatNumber(ctx.gaps.door, 1)} mm para abrir sem raspar.`,
    metric: `${formatNumber(gap, 1)} mm (mín. ${formatNumber(ctx.gaps.door, 1)} mm)`,
    part_uids: [front.part.uid, other.uid],
    fix: fixOf('Ajustar folga', shifts),
  }
}

function outlineCheck(ctx: Context, front: Front, carcass: Box): Check | null {
  const box = ctx.boxes.get(front.part.uid)!
  // An inset door closes inside the furniture: only its neighbours matter...
  if (overlapOn(box, carcass, 2) > CONTACT_TOLERANCE_MM)
    return null

  const tight = IN_PLANE.flatMap(axis => ([-1, 1] as const).map(side => ({
    axis,
    side,
    margin: side === -1 ? box.min[axis] - carcass.min[axis] : carcass.max[axis] - box.max[axis],
  }))).filter(e => e.margin >= -CONTACT_TOLERANCE_MM && ctx.gaps.edge - e.margin > RULES.gap_tolerance_mm)
  if (!tight.length)
    return null

  const smallest = Math.max(0, Math.min(...tight.map(e => e.margin)))
  const where = tight.map(e => SIDE_LABELS[`${e.axis}:${e.side}` as keyof typeof SIDE_LABELS]).join(', ')

  return {
    id: `edge-gap:${front.part.uid}`,
    level: 'warning',
    code: 'door_gap',
    title: 'Sem folga na borda',
    message: `"${front.part.name}" fica a menos de ${formatNumber(ctx.gaps.edge, 1)} mm da borda do móvel (${where}) e pode raspar no que estiver ao lado.`,
    metric: `${formatNumber(smallest, 1)} mm (mín. ${formatNumber(ctx.gaps.edge, 1)} mm)`,
    part_uids: [front.part.uid],
    fix: fixOf('Ajustar folga', tight.map(e => inward(front.part, e.axis, e.side, ctx.gaps.edge - e.margin))),
  }
}

function inward(part: FurniturePart, axis: Axis, side: 1 | -1, by: number): FaceShift {
  return { uid: part.uid, axis, side, by: -side * by }
}

function fixOf(label: string, shifts: FaceShift[]): CheckFix {
  return { label, shifts }
}
