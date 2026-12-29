import type { Context } from './context'
import type { Axis, Box, Check, Joint } from './types'
import type { CrossSection, MaterialSpec } from '@/domain/material'
import type { FurniturePart } from '@/types'
import { formatNumber } from '@/lib/format'
import { GRAVITY } from './context'
import { CONTACT_TOLERANCE_MM, extent, ownBox } from './geometry'
import { isTilted, ownDirection } from './rotation'

/** Steel frames are stiffer than shelves are allowed to be: span / 300. */
const BEAM_SAG_LIMIT = 300
/** Yield divided by this is the working stress of metals; wood bars keep the panels' factor. */
const METAL_SAFETY = 1.67
const WOOD_SAFETY = 3
/** Euler load divided by this is the safe load on a column. */
const BUCKLING_SAFETY = 3
/** Legs rarely share the load evenly (uneven floor, someone sitting on a corner). */
const UNEVEN_SHARE = 1.5
/** Slenderness (effective length / radius of gyration) above which a post feels wobbly. */
const MAX_SLENDERNESS = 200
/** Below this length a bar is a stub or a block, not worth a beam check. */
const MIN_BEAM_MM = 300
/** A leg may lean up to here (~45°) and still be one: past it, the bar is a brace. */
const LEAST_UPRIGHT = 0.7

/**
 * A tube or profile part as a structural member: lying down it is a beam (a
 * rail under a top), standing up it is a column (a leg), even leaning a little.
 * Braces are neither: they only push or pull, and no check here is about them.
 */
class FrameMember {
  readonly part: FurniturePart
  /** Its own box, before it's tilted. */
  readonly box: Box
  /** Height of its upper end. */
  readonly top: number
  readonly spec: MaterialSpec
  /** Axis the bar runs along. */
  readonly axis: Axis
  readonly length: number
  /** How much of its length goes up: 1 standing, 0 lying down. */
  readonly rise: number

  constructor(ctx: Context, part: FurniturePart) {
    this.part = part
    this.box = ownBox(part)
    this.top = ctx.boxes.get(part.uid)!.max[1]
    this.spec = ctx.specs.get(part.uid)!
    this.axis = ([0, 1, 2] as Axis[]).reduce((a, b) => (extent(this.box, b) > extent(this.box, a) ? b : a))
    this.length = extent(this.box, this.axis)
    this.rise = Math.abs(ownDirection(part, this.axis)[1])
  }

  get vertical(): boolean {
    return this.rise >= LEAST_UPRIGHT
  }

  /** Lying level and square on, turned at most about the vertical. */
  get level(): boolean {
    const { x_deg = 0, z_deg = 0 } = isTilted(this.part) ? this.part.rotation : {}
    return this.axis !== 1 && x_deg === 0 && z_deg === 0
  }

  get name(): string {
    return this.part.name
  }

  /** Section resisting a vertical load (beams): horizontal width × vertical height. */
  beamSection(): CrossSection {
    const across: Axis = this.axis === 0 ? 2 : 0
    return this.spec.memberSection(extent(this.box, across), extent(this.box, 1))
  }

  /** Section of a column; it buckles about its weaker axis. */
  columnSection(): { section: CrossSection, inertia: number } {
    const [u, v] = ([0, 1, 2] as Axis[]).filter(a => a !== this.axis) as [Axis, Axis]
    const section = this.spec.memberSection(extent(this.box, u), extent(this.box, v))
    return { section, inertia: Math.min(section.inertia(), section.rotated().inertia()) }
  }

  allowedStress(): number {
    return this.spec.props.strength / (this.spec.isMetal ? METAL_SAFETY : WOOD_SAFETY)
  }

  sizeLabel(): string {
    return this.spec.sizeLabel || `${formatNumber(extent(this.box, 0))} × ${formatNumber(extent(this.box, 2))} mm`
  }
}

/**
 * Beam and column checks for welded or bolted frames: rails must not sag or
 * yield under what rests on them, and legs must not buckle under the whole
 * furniture. Simplified on purpose (simply supported rails, pinned legs), so
 * the verdict errs on the safe side.
 */
export function checkFrames(ctx: Context, joints: Joint[]): Check[] {
  const members = ctx.parts.filter(p => ctx.specs.get(p.uid)!.isBar).map(p => new FrameMember(ctx, p))
  if (!members.length)
    return []

  const loads = restingLoads(ctx, joints)
  const floorBearing = new Set(joints.filter(j => j.b === 'floor' && j.structural).map(j => j.a))
  const columns = members.filter(m => m.vertical && floorBearing.has(m.part.uid))
  const totalN = [...ctx.parts].reduce((sum, p) => sum + (ctx.selfKg.get(p.uid)! + ctx.contentKg.get(p.uid)!) * GRAVITY, 0)
  const checks: Check[] = []

  for (const member of members) {
    if (member.level && !floorBearing.has(member.part.uid) && member.length >= MIN_BEAM_MM)
      checks.push(...beamChecks(ctx, member, loads.get(member.part.uid) ?? 0))
  }

  if (columns.length) {
    // Every part on the floor shares the furniture's weight; the legs get their part of it...
    const perSupport = (totalN / floorBearing.size) * UNEVEN_SHARE
    for (const column of columns)
      checks.push(...columnChecks(joints, column, perSupport / column.rise))
  }

  return checks
}

/**
 * Weight (N) each bar carries from the parts resting on it: every resting part
 * splits its own weight and content among everything under it, by contact area.
 */
function restingLoads(ctx: Context, joints: Joint[]): Map<string, number> {
  const loads = new Map<string, number>()
  const under = new Map<string, Array<{ uid: string, area: number }>>()

  for (const j of joints) {
    // A rail mitred onto a leg rests on it too, though its underside is lower than the leg's top...
    const miter = j.contact?.miter
    if (!j.structural || !j.contact || (j.contact.axis !== 1 && !miter) || j.b === 'floor' || j.b === 'wall')
      continue

    const [lower, upper] = [j.a, j.b].sort((u, v) => ctx.boxes.get(u)!.min[1] - ctx.boxes.get(v)!.min[1]) as [string, string]
    const gap = ctx.boxes.get(lower)![miter ? 'min' : 'max'][1] - ctx.boxes.get(upper)!.min[1]
    if (miter ? gap > -CONTACT_TOLERANCE_MM : Math.abs(gap) > CONTACT_TOLERANCE_MM)
      continue

    const patch = j.contact.patch
    const area = Math.max(1, extent(patch, 0) * extent(patch, 2))
    under.set(upper, [...(under.get(upper) ?? []), { uid: lower, area }])
  }

  for (const [upper, supports] of under) {
    const weightN = (ctx.selfKg.get(upper)! + ctx.contentKg.get(upper)!) * GRAVITY
    const total = supports.reduce((sum, s) => sum + s.area, 0)
    for (const s of supports)
      loads.set(s.uid, (loads.get(s.uid) ?? 0) + weightN * (s.area / total))
  }

  return loads
}

function beamChecks(ctx: Context, member: FrameMember, carriedN: number): Check[] {
  const { part, length } = member
  const section = member.beamSection()
  const E = member.spec.props.elasticity
  const selfN = ctx.selfKg.get(part.uid)! * GRAVITY
  const q = (selfN + carriedN) / length
  const deflection = (5 * q * length ** 4) / (384 * E * section.inertia())
  const limit = length / BEAM_SAG_LIMIT
  const stress = ((q * length ** 2) / 8) / section.modulus()
  const allowed = member.allowedStress()
  const carried = carriedN / GRAVITY
  const what = `"${part.name}" (${member.sizeLabel()}, vão de ${formatNumber(length)} mm${carried >= 0.5 ? `, ~${formatNumber(carried)} kg em cima` : ''})`
  const checks: Check[] = []

  if (stress > allowed) {
    checks.push({
      id: `bending:${part.uid}`,
      level: 'error',
      code: 'bending',
      title: 'A travessa pode deformar de vez',
      message: `${what} fica com ${formatNumber(stress)} MPa; o seguro para ${member.spec.props.label} é ~${formatNumber(allowed)} MPa.`,
      metric: `${formatNumber(stress)} MPa / ${formatNumber(allowed)} MPa`,
      hint: 'Use um tubo mais alto (ex.: 20 × 40 em pé), reduza o vão ou ponha uma perna no meio.',
      part_uids: [part.uid],
    })
  }

  checks.push(deflection > limit
    ? {
        id: `sag:${part.uid}`,
        level: 'warning',
        code: 'sag',
        title: 'A travessa enverga',
        message: `${what} deve envergar ~${formatNumber(deflection, 1)} mm.`,
        metric: `flecha ~${formatNumber(deflection, 1)} mm (limite ${formatNumber(limit, 1)} mm)`,
        hint: 'Use o tubo retangular em pé (a altura conta ao cubo), um tubo maior ou uma travessa intermediária.',
        part_uids: [part.uid],
      }
    : {
        id: `sag:${part.uid}`,
        level: 'info',
        code: 'sag',
        title: 'Travessa firme',
        message: `${what}.`,
        metric: `flecha ~${formatNumber(deflection, 2)} mm (limite ${formatNumber(limit, 1)} mm)`,
        part_uids: [part.uid],
      })

  return checks
}

function columnChecks(joints: Joint[], column: FrameMember, loadN: number): Check[] {
  const { part, length } = column
  const { section, inertia } = column.columnSection()
  const E = column.spec.props.elasticity
  // A leg tied at the top (rails, a top) is pinned at both ends; a free-standing post is a flagpole...
  const tied = joints.some(j => j.structural && j.contact && (j.a === part.uid || j.b === part.uid) && touchesTop(column, j.contact.patch))
  const k = tied ? 1 : 2
  const effective = k * length
  const critical = (Math.PI ** 2 * E * inertia) / effective ** 2
  const safe = critical / BUCKLING_SAFETY
  const crushing = section.area() * column.allowedStress()
  const capacity = Math.min(safe, crushing)
  const slenderness = effective / Math.sqrt(inertia / section.area())
  const what = `"${part.name}" (${column.sizeLabel()}, ${formatNumber(length)} mm)`
  const checks: Check[] = []

  if (loadN > capacity) {
    checks.push({
      id: `buckling:${part.uid}`,
      level: 'error',
      code: 'buckling',
      title: 'A perna pode flambar',
      message: `${what} recebe ~${formatNumber(loadN / GRAVITY)} kg e aguenta ~${formatNumber(capacity / GRAVITY)} kg com segurança.`,
      metric: `${formatNumber(loadN / GRAVITY)} kg / ${formatNumber(capacity / GRAVITY)} kg`,
      hint: 'Use um tubo maior ou de parede mais grossa, ou trave as pernas com travessas.',
      part_uids: [part.uid],
    })
  }
  else {
    checks.push({
      id: `buckling:${part.uid}`,
      level: 'info',
      code: 'buckling',
      title: 'Perna firme',
      message: `${what} recebe ~${formatNumber(loadN / GRAVITY)} kg.`,
      metric: `aguenta ~${formatNumber(capacity / GRAVITY)} kg`,
      part_uids: [part.uid],
    })
  }

  if (slenderness > MAX_SLENDERNESS) {
    checks.push({
      id: `slender:${part.uid}`,
      level: 'warning',
      code: 'slender',
      title: 'Perna fina demais para a altura',
      message: `${what} é esbelta (${formatNumber(slenderness)}; o recomendado é até ${MAX_SLENDERNESS}): vai balançar${tied ? '' : ', ainda mais solta no topo'}.`,
      metric: `esbeltez ${formatNumber(slenderness)}`,
      hint: tied ? 'Use um tubo de seção maior.' : 'Prenda o topo da perna com travessas ou use um tubo maior.',
      part_uids: [part.uid],
    })
  }

  return checks
}

/** Whether a contact patch sits at the upper end of a vertical member. */
function touchesTop(member: FrameMember, patch: Box): boolean {
  return patch.max[1] >= member.top - Math.max(60, member.length * 0.15)
}
