import type { AnalysisInput, Box, Vec3 } from './types'
import type { FamilyProps, HardwareSize } from '@/domain/standards'
import type { FasteningSettings, FurniturePart, HardwareKind, JointOverride, Material, Mechanism, PartRole } from '@/types'
import type { AnalysisSettings, GapSettings } from './settings'
import { DEFAULT_FASTENING } from '@/domain/furniture'
import { MaterialSpec } from '@/domain/material'
import { Standards } from '@/domain/standards'
import { center, extent, partBox, thicknessAxis, union } from './geometry'
import { hardwareFor } from './hardware'
import { FastenerPicker } from './joints/FastenerPicker'
import { PartSolid } from './solid'

export const GRAVITY = 9.81

export const DRAWER_ROLES: PartRole[] = ['drawer_front', 'drawer']
/** Roles of parts that open; the rest is the carcass. */
export const MOVING_ROLES: PartRole[] = ['door', ...DRAWER_ROLES]

/** Everything the rules need about the furniture, computed once per analysis. */
export interface Context {
  input: AnalysisInput
  parts: FurniturePart[]
  byUid: Map<string, FurniturePart>
  boxes: Map<string, Box>
  /** What each part is made of. */
  specs: Map<string, MaterialSpec>
  /** Physical properties of each part's material (shortcut for `specs.get(uid).props`). */
  props: Map<string, FamilyProps>
  fastening: FasteningSettings
  overrides: JointOverride[]
  bounds: Box
  /** Content load on horizontal surfaces, kg/m². */
  loadKgPerM2: number
  gaps: GapSettings
  standards: Standards
  picker: FastenerPicker
  /** What's registered in Materials, the hardware included. */
  materials: Map<number, Material>
  selfKg: Map<string, number>
  contentKg: Map<string, number>
  mechanisms: Mechanism[]
  /** Mechanism each moving part belongs to. */
  movingOf: Map<string, Mechanism>
}

export function createContext(input: AnalysisInput, materials: Map<number, Material>, settings: AnalysisSettings): Context {
  const parts = input.parts
  const boxes = new Map(parts.map(p => [p.uid, partBox(p)]))
  const specs = new Map(parts.map(p => [p.uid, MaterialSpec.of(materials.get(p.material_id))]))
  const props = new Map(parts.map(p => [p.uid, specs.get(p.uid)!.props]))
  const loadKgPerM2 = settings.loads[input.load_profile]
  const standards = Standards.current
  const selfKg = new Map<string, number>()
  const contentKg = new Map<string, number>()

  for (const part of parts) {
    const box = boxes.get(part.uid)!
    const spec = specs.get(part.uid)!
    selfKg.set(part.uid, spec.massKg([extent(box, 0), extent(box, 1), extent(box, 2)]) * new PartSolid(part).fraction)
    contentKg.set(part.uid, !spec.isBar && carriesContent(part, box) ? ((extent(box, 0) * extent(box, 2)) / 1e6) * loadKgPerM2 : 0)
  }

  const known = new Set(parts.map(p => p.uid))
  const mechanisms = (input.mechanisms ?? [])
    .map(m => ({ ...m, part_uids: m.part_uids.filter(uid => known.has(uid)) }))
    .filter(m => m.part_uids.length)
  const movingOf = new Map(mechanisms.flatMap(m => m.part_uids.map(uid => [uid, m] as const)))

  return {
    input,
    parts,
    mechanisms,
    movingOf,
    byUid: new Map(parts.map(p => [p.uid, p])),
    boxes,
    specs,
    props,
    fastening: { ...DEFAULT_FASTENING, ...input.fastening },
    overrides: input.joint_overrides ?? [],
    bounds: union([...boxes.values()]) ?? { min: [0, 0, 0], max: [0, 0, 0] },
    loadKgPerM2,
    gaps: settings.gaps,
    standards,
    picker: new FastenerPicker(standards.hardware),
    materials,
    selfKg,
    contentKg,
  }
}

/** The part's role, except that anything on a hinge acts as a door, and anything on a slide or in a drawer as a drawer. */
export function roleOf(ctx: Context, part: FurniturePart): PartRole {
  const mechanism = ctx.movingOf.get(part.uid)
  if (mechanism)
    return mechanism.kind === 'hinge' ? 'door' : 'drawer'

  return part.role === 'drawer_front' ? 'drawer' : part.role
}

export function isMoving(ctx: Context, part: FurniturePart): boolean {
  const role = roleOf(ctx, part)
  return MOVING_ROLES.includes(role)
}

/** Weight one hinge or one pair of slides carries, kg: what the registered one is rated for, or else the usual. */
export function capacityOf(ctx: Context, kind: HardwareKind, size: HardwareSize): number {
  return hardwareFor(kind, size, ctx.materials.values())?.capacity_kg ?? ctx.standards.hardware.capacity(kind, size)
}

/** Horizontal panels people put things on: shelves, base, top and drawer bottoms. */
export function carriesContent(part: FurniturePart, box: Box): boolean {
  return thicknessAxis(box) === 1
    && part.role !== 'door'
    && part.role !== 'back'
    && extent(box, 0) >= 100
    && extent(box, 2) >= 100
}

/** Centre of mass of the parts (and optionally their content, placed 100 mm above each surface). */
export function centerOfMass(ctx: Context, withContent: boolean): { kg: number, at: Vec3 } {
  let kg = 0
  const sum: Vec3 = [0, 0, 0]

  for (const part of ctx.parts) {
    const box = ctx.boxes.get(part.uid)!
    const c = center(box)
    const self = ctx.selfKg.get(part.uid)!
    const content = withContent ? ctx.contentKg.get(part.uid)! : 0

    kg += self + content
    sum[0] += c[0] * (self + content)
    sum[1] += c[1] * self + (box.max[1] + 100) * content
    sum[2] += c[2] * (self + content)
  }

  return { kg, at: kg > 0 ? sum.map(v => v / kg) as Vec3 : center(ctx.bounds) }
}

export function fmt(value: number, digits = 0): string {
  return new Intl.NumberFormat('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value)
}
