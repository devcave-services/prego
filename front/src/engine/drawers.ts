import type { FurniturePart, Mechanism } from '@/types'
import type { Context } from './context'
import type { Front } from './gaps'
import type { Contact } from './geometry'
import type { Box, Check, FaceShift, Joint, ResolvedMechanism, SlideRail } from './types'
import { formatNumber } from '@/lib/format'
import { capacityOf, DRAWER_ROLES, isMoving, roleOf } from './context'
import { CONTACT_TOLERANCE_MM, extent, overlapOn, thicknessAxis, union } from './geometry'
import { joint } from './joints'
import { screwLine, slideLine } from './joints/hardwareLines'
import { RULES } from './rules'

/** Wider than its clearance by more than this, a slide needs shims to reach. */
const CLEARANCE_SLACK_MM = 1.5
const RAIL_HEIGHT_MM = 45

export function designDrawers(ctx: Context, contacts: Contact[]): { joints: Joint[], checks: Check[], mechanisms: ResolvedMechanism[], fronts: Front[], rails: SlideRail[] } {
  const joints: Joint[] = []
  const checks: Check[] = []
  const mechanisms: ResolvedMechanism[] = []
  const fronts: Front[] = []
  const rails: SlideRail[] = []

  for (const { parts: group, mechanism } of drawerUnits(ctx, contacts)) {
    const boxes = group.map(p => ctx.boxes.get(p.uid)!)
    const all = union(boxes)!
    const front = group.length > 1 ? group.find(p => p.role === 'drawer_front') ?? foremostPanel(ctx, group, all) : undefined
    const body = group.filter(p => p !== front)
    const bodyBox = union(body.map(p => ctx.boxes.get(p.uid)!))!
    const name = front?.name ?? group[0]!.name
    const uids = group.map(p => p.uid)
    const left = support(ctx, bodyBox, -1)
    const right = support(ctx, bodyBox, 1)
    const depth = extent(bodyBox, 2)
    const length = ctx.standards.hardware.slideFor(depth)
    const slideLength = length ?? depth
    const clearance = mechanism?.clearance_mm ?? RULES.slide_clearance_mm
    if (front)
      fronts.push({ part: front, members: new Set(uids) })

    mechanisms.push({
      uid: mechanism?.uid ?? `auto-slide:${uids[0]}`,
      kind: 'slide',
      part_uids: uids,
      anchor_uid: left?.part.uid ?? null,
      edge: null,
      limit: mechanism?.limit ?? Math.round(slideLength),
      count: null,
      clearance_mm: mechanism?.clearance_mm ?? null,
      auto: !mechanism,
      name,
      hinges: 0,
    })

    if (!left || !right) {
      checks.push({
        id: `slides:${uids[0]}`,
        level: 'error',
        code: 'drawer_slide',
        title: 'Gaveta sem corrediças',
        message: `"${name}" precisa de uma lateral de cada lado (a ~${formatNumber(clearance, 1)} mm) para montar as corrediças.`,
        hint: `Deixe a caixa da gaveta ${formatNumber(clearance * 2, 1)} mm mais estreita que o vão entre as laterais.`,
        part_uids: uids,
      })
      continue
    }

    const y = bodyBox.min[1] + extent(bodyBox, 1) / 2
    const marker = (x: number) => ({
      kind: 'slide' as const,
      radius: 5,
      head: [x, y, bodyBox.max[2]] as [number, number, number],
      tip: [x, y, bodyBox.max[2] - slideLength] as [number, number, number],
    })
    const nearest = (side: -1 | 1) => body.reduce((best, p) => {
      const b = ctx.boxes.get(p.uid)!
      const bb = ctx.boxes.get(best.uid)!
      return side < 0 ? (b.min[0] < bb.min[0] ? p : best) : (b.max[0] > bb.max[0] ? p : best)
    })

    joints.push(
      joint({
        id: `slides:${uids[0]}:left`,
        method: 'slides',
        a: nearest(-1).uid,
        b: left.part.uid,
        structural: true,
        fastener: slideLine(length),
        extras: [screwLine(3.5, 16, 12)],
        markers: [marker((left.box.max[0] + bodyBox.min[0]) / 2)],
        notes: [`Par de corrediças de ${formatNumber(slideLength)} mm para "${name}"; 3 parafusos em cada trilho.`],
      }),
      joint({
        id: `slides:${uids[0]}:right`,
        method: 'slides',
        a: nearest(1).uid,
        b: right.part.uid,
        structural: true,
        markers: [marker((bodyBox.max[0] + right.box.min[0]) / 2)],
        notes: ['Mesmo par de corrediças do outro lado.'],
      }),
    )

    rails.push(
      { part_uid: nearest(-1).uid, box: railBox(left.box.max[0], bodyBox.min[0], bodyBox, slideLength) },
      { part_uid: nearest(1).uid, box: railBox(bodyBox.max[0], right.box.min[0], bodyBox, slideLength) },
    )

    const tight = Math.min(left.gap, right.gap) < clearance - RULES.gap_tolerance_mm
    if (tight || Math.max(left.gap, right.gap) > clearance + CLEARANCE_SLACK_MM) {
      const gaps = `${formatNumber(Math.max(0, left.gap), 1)} mm à esquerda e ${formatNumber(Math.max(0, right.gap), 1)} mm à direita`
      checks.push({
        id: `slide-gap:${uids[0]}`,
        level: 'warning',
        code: 'drawer_slide',
        title: tight ? 'Sem espaço para a corrediça' : 'Vão grande para a corrediça',
        message: tight
          ? `"${name}" deixa ${gaps}; a corrediça precisa de ${formatNumber(clearance, 1)} mm de cada lado.`
          : `"${name}" deixa ${gaps}; com mais de ${formatNumber(clearance, 1)} mm a corrediça só alcança com calço.`,
        metric: `${formatNumber(tight ? Math.min(left.gap, right.gap) : Math.max(left.gap, right.gap), 1)} mm (folga mínima ${formatNumber(clearance, 1)} mm)`,
        part_uids: uids,
        fix: {
          label: 'Ajustar caixa às corrediças',
          shifts: body.flatMap(p => fitBetween(p, ctx.boxes.get(p.uid)!, bodyBox, clearance - left.gap, right.gap - clearance)),
        },
      })
    }

    if (!length) {
      checks.push({
        id: `slide-length:${uids[0]}`,
        level: 'warning',
        code: 'drawer_slide',
        title: 'Gaveta rasa',
        message: `"${name}" tem ${formatNumber(depth)} mm de profundidade; a menor corrediça comum tem ${formatNumber(ctx.standards.hardware.lengths('slide')[0] ?? 0)} mm.`,
        part_uids: uids,
      })
    }

    if (mechanism && mechanism.limit > slideLength + 1) {
      checks.push({
        id: `slide-travel:${uids[0]}`,
        level: 'warning',
        code: 'drawer_slide',
        title: 'Curso maior que a corrediça',
        message: `"${name}" está configurada para abrir ${formatNumber(mechanism.limit)} mm, mas a corrediça que cabe tem ${formatNumber(slideLength)} mm.`,
        metric: `${formatNumber(mechanism.limit)} mm / ${formatNumber(slideLength)} mm`,
        hint: 'Reduza o curso na aba Peça ou aprofunde a gaveta.',
        part_uids: uids,
      })
    }

    const load = group.reduce((sum, p) => sum + ctx.selfKg.get(p.uid)! + ctx.contentKg.get(p.uid)!, 0)
    const rating = capacityOf(ctx, 'slide', { length })
    if (load > rating) {
      checks.push({
        id: `slide-load:${uids[0]}`,
        level: 'warning',
        code: 'drawer_slide',
        title: 'Gaveta pesada para a corrediça',
        message: `"${name}" pode chegar a ~${formatNumber(load)} kg; o par de corrediças aguenta ~${formatNumber(rating)} kg.`,
        metric: `${formatNumber(load)} kg / ${formatNumber(rating)} kg`,
        hint: 'Use corrediça reforçada (45 kg) ou divida em gavetas menores.',
        part_uids: uids,
      })
    }
  }

  return { joints, checks, mechanisms, fronts, rails }
}

/** The slide between a side and the drawer box, centred on the box's height and flush with its front. */
function railBox(from: number, to: number, body: Box, length: number): Box {
  const height = Math.min(RAIL_HEIGHT_MM, extent(body, 1) * 0.8)
  const middle = (body.min[1] + body.max[1]) / 2

  return {
    min: [Math.min(from, to), middle - height / 2, body.max[2] - length],
    max: [Math.max(from, to), middle + height / 2, body.max[2]],
  }
}

/**
 * Moves one part of the box so its left side goes `left` mm and its right side
 * `right` mm along X: the box's own sides slide over, what spans them stretches.
 */
function fitBetween(part: FurniturePart, box: Box, body: Box, left: number, right: number): FaceShift[] {
  const upright = thicknessAxis(box) === 0
  const onLeft = (box.min[0] + box.max[0]) / 2 < (body.min[0] + body.max[0]) / 2
  const [min, max] = upright ? (onLeft ? [left, left] : [right, right]) : [left, right]

  return [
    { uid: part.uid, axis: 0, side: -1, by: min },
    { uid: part.uid, axis: 0, side: 1, by: max },
  ]
}

/** The upright panel closing the front, in a drawer whose parts don't say which one it is. */
function foremostPanel(ctx: Context, group: FurniturePart[], all: Box): FurniturePart | undefined {
  return group.find((p) => {
    const box = ctx.boxes.get(p.uid)!
    return thicknessAxis(box) === 2 && Math.abs(box.max[2] - all.max[2]) <= CONTACT_TOLERANCE_MM
  })
}

/** Slide mechanisms first; drawer parts outside them are grouped by contact into one drawer each. */
function drawerUnits(ctx: Context, contacts: Contact[]): Array<{ parts: FurniturePart[], mechanism: Mechanism | null }> {
  const units = ctx.mechanisms
    .filter(m => m.kind === 'slide')
    .map(m => ({ parts: m.part_uids.map(uid => ctx.byUid.get(uid)!), mechanism: m as Mechanism | null }))

  const loose = ctx.parts.filter(p => DRAWER_ROLES.includes(p.role) && !ctx.movingOf.has(p.uid))
  const parent = new Map(loose.map(p => [p.uid, p.uid]))
  const find = (uid: string): string => {
    const p = parent.get(uid)!
    return p === uid ? uid : find(p)
  }

  for (const c of contacts) {
    if (parent.has(c.a.uid) && parent.has(c.b.uid))
      parent.set(find(c.a.uid), find(c.b.uid))
  }

  const groups = new Map<string, FurniturePart[]>()
  for (const p of loose)
    groups.set(find(p.uid), [...(groups.get(find(p.uid)) ?? []), p])

  return [...units, ...[...groups.values()].map(parts => ({ parts, mechanism: null }))]
}

/** Closest carcass panel beside the drawer body, within slide distance. */
function support(ctx: Context, body: Box, side: -1 | 1): { part: FurniturePart, box: Box, gap: number } | null {
  let best: { part: FurniturePart, box: Box, gap: number } | null = null

  for (const part of ctx.parts) {
    if (isMoving(ctx, part) || roleOf(ctx, part) === 'back')
      continue

    const box = ctx.boxes.get(part.uid)!
    const gap = side < 0 ? body.min[0] - box.max[0] : box.min[0] - body.max[0]

    if (gap < -CONTACT_TOLERANCE_MM || gap > RULES.max_slide_clearance_mm)
      continue
    if (overlapOn(box, body, 1) < Math.min(50, extent(body, 1) / 2) || overlapOn(box, body, 2) < extent(body, 2) / 2)
      continue
    if (!best || gap < best.gap)
      best = { part, box, gap }
  }

  return best
}
