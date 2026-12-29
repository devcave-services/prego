import type { FurniturePart } from '@/types'
import type { Context } from './context'
import type { Box, Check, FastenerMarker, Joint } from './types'
import { formatNumber } from '@/lib/format'
import { jointKey } from '@/domain/furniture'
import { centerOfMass, GRAVITY, MOVING_ROLES } from './context'
import { isTilted } from './rotation'
import { clusters, CONTACT_TOLERANCE_MM, extent, overlapOn, thickness, thicknessAxis, union } from './geometry'
import { evenly } from './doors'
import { joint, THIN_PANEL_MM } from './joints'
import { screwLine, wallAnchorLine, wallBracketLine } from './joints/hardwareLines'

const ANCHOR_SPACING_MM = 600
const ANCHOR_EDGE_MM = 60
/** Panels at least this thick can be screwed straight to the wall. */
const MIN_WALL_PANEL_MM = 12

const WALL_NOTE = 'Calculado para alvenaria maciça (tijolo/concreto) com bucha 8 mm. Em tijolo furado use bucha própria; em drywall, bucha basculante nos montantes.'

export interface Supports {
  joints: Joint[]
  checks: Check[]
  /** Parts held by the floor or the wall. */
  grounded: Set<string>
}

/** Floor bearing and wall anchors, according to the furniture's mounting. */
export function designSupports(ctx: Context): Supports {
  const result: Supports = { joints: [], checks: [], grounded: new Set() }
  const { mounting } = ctx.input

  if (mounting !== 'wall')
    floor(ctx, result)
  if (mounting !== 'floor')
    wall(ctx, result)

  return result
}

function floor(ctx: Context, result: Supports) {
  const onFloor = ctx.parts.filter(p => ctx.boxes.get(p.uid)!.min[1] <= CONTACT_TOLERANCE_MM)

  if (!onFloor.length) {
    result.checks.push({
      id: 'no-floor',
      level: 'error',
      code: 'no_floor',
      title: 'Nada apoia no chão',
      message: 'Nenhuma peça toca o chão (Y = 0).',
      hint: 'Desça o móvel até o chão ou mude a fixação para "Suspenso na parede".',
      part_uids: [],
    })
    return
  }

  for (const part of onFloor) {
    result.grounded.add(part.uid)
    result.joints.push(joint({ id: `floor:${part.uid}`, method: 'bearing', a: part.uid, b: 'floor', structural: true, notes: ['Apoiada no chão.'] }))
  }
}

function wall(ctx: Context, result: Supports) {
  const behind = ctx.parts.filter(p => ctx.boxes.get(p.uid)!.min[2] < -CONTACT_TOLERANCE_MM)
  if (behind.length) {
    result.checks.push({
      id: 'behind-wall',
      level: 'error',
      code: 'behind_wall',
      title: 'Peça dentro da parede',
      message: `${names(behind)} passa${behind.length > 1 ? 'm' : ''} para trás da parede (Z < 0).`,
      hint: 'A parede fica em Z = 0: o fundo do móvel deve encostar nela.',
      part_uids: behind.map(p => p.uid),
    })
  }

  const { atWall, backDepth, panels, edges } = reachingWall(ctx)

  if (!atWall.length && !edges.length) {
    result.checks.push({
      id: 'no-wall',
      level: 'error',
      code: 'no_wall',
      title: 'Nada encosta na parede',
      message: 'Nenhuma peça encosta na parede (Z = 0).',
      hint: 'Encoste o fundo do móvel em Z = 0 ou mude a fixação para "Apoiado no chão".',
      part_uids: [],
    })
    return
  }

  if (ctx.input.mounting === 'floor_wall') {
    const hanging = hangingGroups(ctx)
    const uids = new Set(hanging.flatMap(group => group.parts.map(p => p.uid)))
    antiTip(ctx, result, [...panels, ...edges].filter(p => !uids.has(p.uid)))
    hanging.forEach((group, i) => hangGroup(group, result, i))
    return
  }

  // Things that only meet (a TV panel and the cabinet beside it) don't hold each other: each has its own fixings...
  const separate = bodies(ctx).filter((body) => {
    const reaching = reachingWall(body)
    return reaching.panels.length || reaching.edges.length
  })
  if (separate.length > 1) {
    separate.forEach((body, i) => hangGroup(body, result, i))
    return
  }

  if (panels.length) {
    hangPanels(ctx, result, panels)
    return
  }

  if (edges.length) {
    hangOnBrackets(ctx, result, edges, backDepth > 0)
    return
  }

  result.checks.push({
    id: 'wall-thin-back',
    level: 'error',
    code: 'wall_anchor',
    title: 'Preso à parede só pelo fundo',
    message: `Só o fundo de ${formatNumber(backDepth)} mm encosta na parede; um fundo fino não segura o peso do móvel.`,
    hint: 'Adicione uma travessa de fixação (≥ 15 mm) atrás, encostada na parede, ou encoste as laterais nela.',
    part_uids: atWall.map(p => p.uid),
  })
}

/** What can be fixed to the wall: thick panels flat against it, and the edges of panels that reach it. */
function reachingWall(ctx: Context) {
  const atWall = ctx.parts.filter(p => Math.abs(ctx.boxes.get(p.uid)!.min[2]) <= CONTACT_TOLERANCE_MM)
  const backDepth = Math.max(0, ...atWall
    .filter(p => !isTilted(p))
    .map(p => ctx.boxes.get(p.uid)!)
    .filter(b => thicknessAxis(b) === 2 && thickness(b) <= THIN_PANEL_MM)
    .map(b => b.max[2]))
  // A tilted part only touches the wall with a corner...
  const holdable = (p: FurniturePart) => !isTilted(p) && !MOVING_ROLES.includes(p.role) && p.role !== 'adjustable_shelf'
  const panels = atWall.filter((p) => {
    const box = ctx.boxes.get(p.uid)!
    return holdable(p) && thicknessAxis(box) === 2 && thickness(box) >= MIN_WALL_PANEL_MM
  })
  const edges = ctx.parts.filter((p) => {
    const box = ctx.boxes.get(p.uid)!
    return holdable(p)
      && thicknessAxis(box) !== 2
      && thickness(box) >= MIN_WALL_PANEL_MM
      && box.min[2] >= -CONTACT_TOLERANCE_MM
      && box.min[2] <= backDepth + CONTACT_TOLERANCE_MM
  })

  return { atWall, backDepth, panels, edges }
}

/**
 * The parts that hang together, each group as a furniture of its own. Parts set
 * to only touch are not joined, and only a door or a drawer is held by something
 * it doesn't touch.
 */
function bodies(ctx: Context): Context[] {
  const loose = new Set(ctx.overrides.filter(o => o.method === 'none').map(o => o.key))
  const moves = (p: FurniturePart) => MOVING_ROLES.includes(p.role)
  const apart = (i: number, j: number) => {
    const [a, b] = [ctx.parts[i]!, ctx.parts[j]!]
    const touching = ([0, 1, 2] as const).every(axis => overlapOn(ctx.boxes.get(a.uid)!, ctx.boxes.get(b.uid)!, axis) >= -CONTACT_TOLERANCE_MM)
    return loose.has(jointKey(a.uid, b.uid)) || (!touching && !moves(a) && !moves(b))
  }

  return clusters(ctx.parts.map(p => ctx.boxes.get(p.uid)!), undefined, apart)
    .map(group => group.map(i => ctx.parts[i]!))
    .map(parts => ({ ...ctx, parts, bounds: union(parts.map(p => ctx.boxes.get(p.uid)!))! }))
}

/** Wall cabinets drawn over the ones on the floor, in the same furniture: nothing under them takes their weight. */
function hangingGroups(ctx: Context): Context[] {
  return bodies(ctx).filter(group => group.bounds.min[1] > CONTACT_TOLERANCE_MM)
}

function hangGroup(group: Context, result: Supports, index: number) {
  const { panels, edges, backDepth } = reachingWall(group)
  const own: Supports = { joints: result.joints, checks: [], grounded: result.grounded }
  if (panels.length)
    hangPanels(group, own, panels)
  else if (edges.length)
    hangOnBrackets(group, own, edges, backDepth > 0)

  result.checks.push(...own.checks.map(check => ({ ...check, id: `${check.id}:${index}` })))
}

/** Anchors straight through thick panels that lie flat on the wall (TV panels, hanging rails). */
function hangPanels(ctx: Context, result: Supports, panels: FurniturePart[]) {
  const { kg, at } = centerOfMass(ctx, true)
  const load = kg * GRAVITY
  const hold = anchorHold(ctx)
  const totalArea = panels.reduce((sum, p) => sum + area(ctx.boxes.get(p.uid)!), 0)
  const checksBefore = result.checks.length
  let anchors = 0
  let worstTension = 0

  for (const panel of panels) {
    const box = ctx.boxes.get(panel.uid)!
    const share = load * (area(box) / totalArea)
    const twoRows = extent(box, 1) >= 300
    const topY = box.max[1] - ANCHOR_EDGE_MM
    const lever = Math.max(topY - box.min[1], 50)
    const perRow = Math.max(2, Math.ceil((extent(box, 0) - ANCHOR_EDGE_MM * 2) / ANCHOR_SPACING_MM) + 1)
    const top = Math.max(perRow, Math.ceil((share * at[2]) / lever / hold.tension))
    let bottom = twoRows ? perRow : 0
    const shortShear = Math.ceil(share / hold.shear) - (top + bottom)
    if (shortShear > 0)
      bottom += shortShear

    const xs = (n: number) => evenly(box.min[0], box.max[0], n, Math.min(ANCHOR_EDGE_MM, extent(box, 0) / 4))
    const rows: Array<[number, number[]]> = [[twoRows ? topY : (box.min[1] + box.max[1]) / 2, xs(top)]]
    if (bottom)
      rows.push([box.min[1] + ANCHOR_EDGE_MM, xs(bottom)])

    const length = [50, 60, 70, 80, 100].find(l => l >= thickness(box) + 40) ?? 100
    const tension = (share * at[2]) / lever / top

    worstTension = Math.max(worstTension, tension)
    anchors += top + bottom
    result.grounded.add(panel.uid)
    result.joints.push(joint({
      id: `wall:${panel.uid}`,
      method: 'wall_anchors',
      a: panel.uid,
      b: 'wall',
      structural: true,
      fastener: wallAnchorLine(length, top + bottom),
      markers: rows.flatMap(([y, positions]) => positions.map(x => anchorMarker(x, y, box.max[2]))),
      notes: [`${top + bottom} buchas: ${top} em cima, ${bottom} embaixo, a ${ANCHOR_EDGE_MM} mm das bordas.`, WALL_NOTE],
    }))

    const spacing = (extent(box, 0) - ANCHOR_EDGE_MM * 2) / Math.max(top - 1, 1)
    if (spacing < 100) {
      result.checks.push({
        id: `wall-load:${panel.uid}`,
        level: 'error',
        code: 'wall_anchor',
        title: 'Carga alta demais para buchas comuns',
        message: `"${panel.name}" precisaria de ${top} buchas na linha de cima (a cada ${formatNumber(spacing)} mm) para segurar o peso afastado da parede.`,
        hint: 'Use chumbadores/parabolts, mãos-francesas, ou apoie parte do peso no chão.',
        part_uids: [panel.uid],
      })
    }
  }

  if (result.checks.length === checksBefore)
    result.checks.push(wallSummary(kg, at[2], anchors, worstTension, hold.tension))
}

/** Cabinets whose sides reach the wall: L brackets (or hanging-cabinet brackets) on the inside of each side. */
function hangOnBrackets(ctx: Context, result: Supports, edges: FurniturePart[], hasThinBack: boolean) {
  const vertical = edges.filter(p => thicknessAxis(ctx.boxes.get(p.uid)!) !== 1)
  const targets = vertical.length ? vertical : edges
  const { kg, at } = centerOfMass(ctx, true)
  const middle = (ctx.bounds.min[0] + ctx.bounds.max[0]) / 2
  let tops = 0
  let total = 0
  let topY = ctx.bounds.min[1]

  const plans = targets.map((part) => {
    const box = ctx.boxes.get(part.uid)!
    const tall = extent(box, 1) >= 300
    const points: Array<[number, number]> = thicknessAxis(box) === 1
      ? evenly(box.min[0], box.max[0], 2, Math.min(50, extent(box, 0) / 4)).map(x => [x, box.max[1] + 15])
      : (tall ? [box.max[1] - 50, box.min[1] + 50] : [(box.min[1] + box.max[1]) / 2])
          .map(y => [box.min[0] + extent(box, 0) / 2 < middle ? box.max[0] + 20 : box.min[0] - 20, y])

    tops += thicknessAxis(box) === 1 ? points.length : 1
    total += points.length
    topY = Math.max(topY, ...points.map(p => p[1]))

    return { part, points }
  })

  const lever = Math.max(topY - ctx.bounds.min[1], 50)
  const tension = (kg * GRAVITY * at[2]) / lever / Math.max(tops, 1)
  const shear = (kg * GRAVITY) / Math.max(total, 1)
  const hold = anchorHold(ctx)

  for (const { part, points } of plans) {
    result.grounded.add(part.uid)
    result.joints.push(joint({
      id: `wall:${part.uid}`,
      method: 'brackets',
      a: part.uid,
      b: 'wall',
      structural: true,
      fastener: wallBracketLine('Cantoneira L 40 mm + bucha S8', 40, points.length),
      extras: [screwLine(3.5, 16, points.length * 2)],
      markers: points.map(([x, y]) => bracketMarker(x, y)),
      notes: [
        `${points.length} cantoneira${points.length > 1 ? 's' : ''} por dentro de "${part.name}", parafusada${points.length > 1 ? 's' : ''} na parede.`,
        ...(hasThinBack ? ['O fundo fino não entra na conta: quem segura são as laterais.'] : []),
        WALL_NOTE,
      ],
    }))
  }

  if (tension > hold.tension || shear > hold.shear) {
    result.checks.push({
      id: 'wall-brackets',
      level: 'error',
      code: 'wall_anchor',
      title: 'Cantoneiras não seguram o peso',
      message: `Com ~${formatNumber(kg)} kg (móvel + conteúdo), cada cantoneira de cima seria puxada com ~${formatNumber(tension / GRAVITY)} kgf (limite ~${formatNumber(hold.tension / GRAVITY)} kgf).`,
      metric: `${formatNumber(tension / GRAVITY)} kgf / ${formatNumber(hold.tension / GRAVITY)} kgf`,
      hint: 'Use suporte para armário aéreo (regulável), uma travessa de fixação atrás com mais buchas, ou reduza a carga.',
      part_uids: targets.map(p => p.uid),
    })
  }
  else {
    result.checks.push(wallSummary(kg, at[2], total, tension, hold.tension))
  }
}

/** Tall furniture standing on the floor: two anti-tip brackets at the top. */
function antiTip(ctx: Context, result: Supports, candidates: FurniturePart[]) {
  // The highest piece, preferring a horizontal top: the brackets sit on it, against the wall...
  const height = (p: FurniturePart) => ctx.boxes.get(p.uid)!.max[1] + (thicknessAxis(ctx.boxes.get(p.uid)!) === 1 ? 0.5 : 0)
  const top = candidates.reduce<FurniturePart | null>((best, p) => !best || height(p) > height(best) ? p : best, null)

  if (!top) {
    result.checks.push({
      id: 'anti-tip-missing',
      level: 'warning',
      code: 'anti_tip',
      title: 'Nada para prender na parede',
      message: 'Nenhuma peça firme encosta na parede para receber a fixação anti-tombamento.',
      hint: 'Encoste as laterais ou o tampo em Z = 0, ou adicione uma travessa atrás.',
      part_uids: [],
    })
    return
  }

  const box = ctx.boxes.get(top.uid)!
  const xs = evenly(box.min[0], box.max[0], 2, extent(box, 0) * 0.15)
  const y = thicknessAxis(box) === 1 ? box.max[1] + 15 : box.max[1] - 30

  result.grounded.add(top.uid)
  result.joints.push(joint({
    id: `wall:${top.uid}`,
    method: 'brackets',
    a: top.uid,
    b: 'wall',
    structural: true,
    fastener: wallBracketLine('Cantoneira anti-tombamento + bucha S6', 40, 2),
    extras: [screwLine(3.5, 16, 4)],
    markers: xs.map(x => bracketMarker(x, y)),
    notes: ['Duas cantoneiras no alto, presas em peça firme e na parede, impedem o móvel de tombar. Não seguram o peso: ele fica no chão.', WALL_NOTE],
  }))
}

/** Safe loads of one plug and its screw in solid brick or concrete, N. */
function anchorHold({ standards: { hardware } }: Context): { tension: number, shear: number } {
  return { tension: hardware.tension('wall_anchor'), shear: hardware.shear('wall_anchor') }
}

function wallSummary(kg: number, offset: number, anchors: number, tension: number, limit: number): Check {
  return {
    id: 'wall-summary',
    level: 'info',
    code: 'wall_anchor',
    title: 'Fixação na parede',
    message: `~${formatNumber(kg)} kg (móvel + conteúdo) com o centro de massa a ${formatNumber(offset)} mm da parede, em ${anchors} pontos de fixação.`,
    metric: `${formatNumber(tension / GRAVITY, 1)} kgf por bucha de cima (limite ~${formatNumber(limit / GRAVITY)} kgf)`,
    part_uids: [],
  }
}

function anchorMarker(x: number, y: number, front: number): FastenerMarker {
  return { kind: 'wall_anchor', radius: 4, head: [x, y, front], tip: [x, y, -45] }
}

function bracketMarker(x: number, y: number): FastenerMarker {
  return { kind: 'bracket', radius: 4, head: [x, y, 30], tip: [x, y, -35] }
}

function area(box: Box): number {
  return extent(box, 0) * extent(box, 1)
}

function names(parts: FurniturePart[]): string {
  const list = parts.slice(0, 2).map(p => `"${p.name}"`).join(', ')
  return parts.length > 2 ? `${list} e mais ${parts.length - 2}` : list
}
