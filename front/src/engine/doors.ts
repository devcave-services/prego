import type { FurniturePart, HingeEdge, Mechanism } from '@/types'
import type { Context } from './context'
import type { Front } from './gaps'
import type { Contact } from './geometry'
import type { Axis, Box, Check, FastenerLine, Joint, ResolvedMechanism } from './types'
import { formatNumber } from '@/lib/format'
import { capacityOf, GRAVITY, isMoving } from './context'
import { center, CONTACT_TOLERANCE_MM, extent, overlapOn, planeAxes, thicknessAxis } from './geometry'
import { at, joint } from './joints'
import { foldingStayLine, gasStrutLine, hingeLine, screwLine } from './joints/hardwareLines'
import { RULES } from './rules'

/** Above this a single door sags and twists its hinges. */
const MAX_DOOR_WIDTH_MM = 600
/** Cup centre from the door edge (35 mm cup, ~5 mm boring distance). */
const CUP_FROM_EDGE_MM = 22.5
/** Lever arm of a gas strut on a lift-up door, used to size it. */
const STRUT_LEVER_M = 0.1

const EDGE_AXIS: Record<HingeEdge, { axis: Axis, side: 1 | -1 }> = {
  left: { axis: 0, side: -1 },
  right: { axis: 0, side: 1 },
  bottom: { axis: 1, side: -1 },
  top: { axis: 1, side: 1 },
  back: { axis: 2, side: -1 },
  front: { axis: 2, side: 1 },
}

export function edgeAxis(edge: HingeEdge): { axis: Axis, side: 1 | -1 } {
  return EDGE_AXIS[edge]
}

export function edgeName(axis: Axis, side: 1 | -1): HingeEdge {
  return (Object.keys(EDGE_AXIS) as HingeEdge[]).find(e => EDGE_AXIS[e].axis === axis && EDGE_AXIS[e].side === side)!
}

/** Edges around the panel's face (a hinge never goes across the thickness). */
export function hingeEdges(box: Box): HingeEdge[] {
  const t = thicknessAxis(box)
  return (Object.keys(EDGE_AXIS) as HingeEdge[]).filter(e => EDGE_AXIS[e].axis !== t)
}

/** Lift-up flaps and lids fight gravity; drop-down flaps fall open; side-hinged doors do neither. */
export function swing(box: Box, edge: HingeEdge): 'side' | 'lift' | 'drop' {
  const { axis } = EDGE_AXIS[edge]
  const hingeLine = planeAxes(thicknessAxis(box)).find(a => a !== axis)!

  if (hingeLine === 1)
    return 'side'

  return edge === 'bottom' ? 'drop' : 'lift'
}

export function defaultHingeLimit(box: Box, edge: HingeEdge): number {
  return { side: RULES.hinge_limit_deg, lift: RULES.flap_limit_deg, drop: 90 }[swing(box, edge)]
}

/** Hinge count by door height, as in the usual hinge-maker tables, or by what each one carries. */
export function hingesFor(heightMm: number, weightKg: number, kgPerHinge: number): number {
  const byHeight = heightMm <= 900 ? 2 : heightMm <= 1600 ? 3 : heightMm <= 2000 ? 4 : heightMm <= 2400 ? 5 : 6

  return Math.max(byHeight, Math.ceil(weightKg / kgPerHinge))
}

/** A strip of the carcass the door touches along one of its edges: where the hinges go. */
export interface HingeStrip {
  contact: Contact
  other: FurniturePart
  /** Axis of the hinge line. */
  line: Axis
  /** In-plane axis across the hinge line. */
  across: Axis
  edge: HingeEdge
  length: number
}

export function hingeStrips(ctx: Context, door: FurniturePart, contacts: Contact[], mechanism: Mechanism | null): HingeStrip[] {
  const D = ctx.boxes.get(door.uid)!
  const tD = thicknessAxis(D)
  const members = new Set(mechanism?.part_uids ?? [door.uid])

  return contacts
    .filter(c => c.a === door || c.b === door)
    .flatMap((c) => {
      const other = c.a === door ? c.b : c.a
      if (members.has(other.uid) || isMoving(ctx, other))
        return []

      const [u, v] = planeAxes(c.axis)
      const line: Axis = extent(c.patch, u) >= extent(c.patch, v) ? u : v
      if (line === tD)
        return []

      const across = planeAxes(tD).find(a => a !== line)!
      const middle = (c.patch.min[across] + c.patch.max[across]) / 2
      const edge = edgeName(across, middle < center(D)[across] ? -1 : 1)

      return [{ contact: c, other, line, across, edge, length: extent(c.patch, line) }]
    })
    .filter(s => !mechanism?.edge || s.edge === mechanism.edge)
    .sort((x, y) =>
      Number(y.other.uid === mechanism?.anchor_uid) - Number(x.other.uid === mechanism?.anchor_uid)
      || Number(y.line === 1) - Number(x.line === 1)
      || y.length - x.length)
}

export function designDoors(ctx: Context, contacts: Contact[]): { joints: Joint[], checks: Check[], mechanisms: ResolvedMechanism[], fronts: Front[] } {
  const joints: Joint[] = []
  const checks: Check[] = []
  const mechanisms: ResolvedMechanism[] = []
  const fronts: Front[] = []

  for (const { door, mechanism } of doorUnits(ctx)) {
    const D = ctx.boxes.get(door.uid)!
    const tD = thicknessAxis(D)
    const weight = (mechanism?.part_uids ?? [door.uid]).reduce((kg, uid) => kg + ctx.selfKg.get(uid)!, 0)
    // An inset door has a gap to the side its hinges bridge...
    const strip = hingeStrips(ctx, door, contacts, mechanism)[0]
      ?? hingeStrips(ctx, door, contactsAcrossGap(ctx, door), mechanism)[0]
    if (tD === 2)
      fronts.push({ part: door, members: new Set(mechanism?.part_uids ?? [door.uid]) })

    if (!strip) {
      const side = mechanism?.edge ? ` do lado ${EDGE_LABELS[mechanism.edge]}` : ''
      checks.push({
        id: `hinge:${door.uid}`,
        level: 'error',
        code: 'hinge',
        title: 'Porta sem onde prender',
        message: `"${door.name}" não encosta em nenhuma lateral, base ou tampo${side} para receber as dobradiças.`,
        hint: mechanism?.edge
          ? 'Encoste a porta numa peça fixa desse lado, ou troque o lado da dobradiça na aba Peça.'
          : 'Encoste a porta na frente das laterais (porta sobreposta) ou no vão, sem folga entre ela e a lateral.',
        part_uids: [door.uid],
      })

      if (mechanism) {
        const edge = mechanism.edge ?? 'left'
        mechanisms.push({ ...mechanism, edge, auto: false, name: door.name, hinges: mechanism.count ?? 2 })
      }
      continue
    }

    const L = strip.line
    const E = strip.across
    const height = extent(D, L)
    const width = extent(D, E)
    const recommended = hingesFor(height, weight, capacityOf(ctx, 'hinge', { diameter: 35 }))
    const count = mechanism?.count ?? recommended
    const positions = evenly(strip.contact.patch.min[L], strip.contact.patch.max[L], count, Math.min(100, strip.length / 5))
    const cup = EDGE_AXIS[strip.edge].side < 0 ? D.min[E] + CUP_FROM_EDGE_MM : D.max[E] - CUP_FROM_EDGE_MM
    const { face, dir } = innerFace(ctx, strip.contact, D, tD)
    const kind = swing(D, strip.edge)
    const stays = stayFor(ctx, kind, weight, width, height)

    joints.push(joint({
      id: `hinges:${door.uid}`,
      method: 'hinges',
      a: door.uid,
      b: strip.other.uid,
      structural: true,
      contact: { axis: strip.contact.axis, patch: strip.contact.patch },
      fastener: hingeLine(count),
      extras: [screwLine(3.5, 16, count * 4), ...(stays ? [stays.line] : [])],
      markers: positions.map(p => ({
        kind: 'hinge' as const,
        radius: 17.5,
        head: at({ [tD]: face, [L]: p, [E]: cup }),
        tip: at({ [tD]: face + dir * 12, [L]: p, [E]: cup }),
      })),
      notes: [
        `${count} dobradiças ${EDGE_LABELS[strip.edge]} em "${strip.other.name}" para uma porta de ~${formatNumber(weight, 1)} kg e ${formatNumber(height)} mm.`,
        `Caneco Ø 35 mm a ${formatNumber(CUP_FROM_EDGE_MM, 1)} mm da borda, a ~100 mm das pontas.`,
        ...(stays ? [stays.note] : []),
      ],
    }))

    mechanisms.push({
      uid: mechanism?.uid ?? `auto-hinge:${door.uid}`,
      kind: 'hinge',
      part_uids: mechanism?.part_uids ?? [door.uid],
      anchor_uid: strip.other.uid,
      edge: strip.edge,
      limit: mechanism?.limit ?? defaultHingeLimit(D, strip.edge),
      count: mechanism?.count ?? null,
      clearance_mm: null,
      auto: !mechanism,
      name: door.name,
      hinges: count,
    })

    if (count < recommended) {
      checks.push({
        id: `hinge-count:${door.uid}`,
        level: 'warning',
        code: 'hinge',
        title: 'Poucas dobradiças',
        message: `"${door.name}" tem ${count} dobradiças; para ${formatNumber(height)} mm e ~${formatNumber(weight, 1)} kg o recomendado é ${recommended}.`,
        metric: `${count} de ${recommended}`,
        hint: 'Aumente a quantidade na aba Peça ou deixe em "Automático".',
        part_uids: [door.uid],
      })
    }

    if (kind === 'side' && width > MAX_DOOR_WIDTH_MM) {
      checks.push({
        id: `door-width:${door.uid}`,
        level: 'warning',
        code: 'door_width',
        title: 'Porta larga demais',
        message: `"${door.name}" tem ${formatNumber(width)} mm de largura. Acima de ${MAX_DOOR_WIDTH_MM} mm a porta tende a cair e empenar.`,
        metric: `${formatNumber(width)} mm (máx. ${MAX_DOOR_WIDTH_MM} mm)`,
        hint: 'Divida em duas portas ou use portas de correr.',
        part_uids: [door.uid],
      })
    }
  }

  return { joints, checks, mechanisms, fronts }
}

/** Fixed parts beside an inset door, near enough for its hinges, as if they touched. */
function contactsAcrossGap(ctx: Context, door: FurniturePart): Contact[] {
  const D = ctx.boxes.get(door.uid)!
  const tD = thicknessAxis(D)
  const reach = ctx.gaps.door + RULES.hinge_reach_mm

  return ctx.parts.filter(other => other !== door && !isMoving(ctx, other)).flatMap((other) => {
    const O = ctx.boxes.get(other.uid)!
    const axis = planeAxes(tD).find(a => overlapOn(D, O, a) <= CONTACT_TOLERANCE_MM)
    if (axis === undefined || -overlapOn(D, O, axis) > reach || planeAxes(axis).some(a => overlapOn(D, O, a) < 2))
      return []

    const side = O.min[axis] >= D.max[axis] - CONTACT_TOLERANCE_MM ? 1 : -1
    const plane = side === 1 ? (D.max[axis] + O.min[axis]) / 2 : (D.min[axis] + O.max[axis]) / 2
    const patch: Box = { min: [0, 0, 0], max: [0, 0, 0] }
    patch.min[axis] = plane
    patch.max[axis] = plane
    for (const a of planeAxes(axis)) {
      patch.min[a] = Math.max(D.min[a], O.min[a])
      patch.max[a] = Math.min(D.max[a], O.max[a])
    }

    return [{ a: door, b: other, axis, side, patch }]
  })
}

export const EDGE_LABELS: Record<HingeEdge, string> = {
  left: 'à esquerda',
  right: 'à direita',
  bottom: 'embaixo',
  top: 'em cima',
  back: 'atrás',
  front: 'na frente',
}

/** Each hinge mechanism (by its biggest panel) plus every door the user did not give a mechanism. */
function doorUnits(ctx: Context): Array<{ door: FurniturePart, mechanism: Mechanism | null }> {
  const units: Array<{ door: FurniturePart, mechanism: Mechanism | null }> = []

  for (const mechanism of ctx.mechanisms.filter(m => m.kind === 'hinge')) {
    const members = mechanism.part_uids.map(uid => ctx.byUid.get(uid)!)
    const door = members.reduce((best, p) => faceArea(ctx.boxes.get(p.uid)!) > faceArea(ctx.boxes.get(best.uid)!) ? p : best)
    units.push({ door, mechanism })
  }

  for (const part of ctx.parts) {
    if (part.role === 'door' && !ctx.movingOf.has(part.uid))
      units.push({ door: part, mechanism: null })
  }

  return units
}

function faceArea(box: Box): number {
  const [u, v] = planeAxes(thicknessAxis(box))
  return extent(box, u) * extent(box, v)
}

/** Gas strut for lift-up flaps and lids, stay for drop-down flaps, sized from the door's torque when horizontal. */
function stayFor(ctx: Context, kind: 'side' | 'lift' | 'drop', weightKg: number, width: number, height: number): { line: FastenerLine, note: string } | null {
  if (kind === 'side')
    return null

  const torque = weightKg * GRAVITY * (width / 2 / 1000)
  const quantity = height > 500 ? 2 : 1

  if (kind === 'drop') {
    return {
      line: foldingStayLine(quantity),
      note: `Porta basculante para baixo: ${quantity} compasso(s) seguram ~${formatNumber(torque, 1)} N·m quando aberta.`,
    }
  }

  const force = torque / (STRUT_LEVER_M * quantity)
  const rating = ctx.standards.hardware.strutFor(force)

  return {
    line: gasStrutLine(rating, quantity),
    note: `Abre para cima: ${quantity} pistão(ões) de ${rating} N seguram ~${formatNumber(torque, 1)} N·m (porta na horizontal).`,
  }
}

/** The door face that looks into the carcass: where the hinge cups are bored. */
function innerFace(ctx: Context, c: Contact, D: Box, tD: Axis): { face: number, dir: 1 | -1 } {
  if (c.axis === tD) {
    const face = c.patch.min[tD]
    return { face, dir: center(D)[tD] > face ? 1 : -1 }
  }

  const middle = center(ctx.bounds)[tD]
  return Math.abs(D.min[tD] - middle) <= Math.abs(D.max[tD] - middle)
    ? { face: D.min[tD], dir: 1 }
    : { face: D.max[tD], dir: -1 }
}

/** `count` points from `start + edge` to `end - edge`. */
export function evenly(start: number, end: number, count: number, edge: number): number[] {
  if (count <= 1)
    return [(start + end) / 2]

  const step = (end - start - edge * 2) / (count - 1)
  return Array.from({ length: count }, (_, i) => start + edge + i * step)
}
