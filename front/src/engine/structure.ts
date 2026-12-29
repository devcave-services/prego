import type { FurniturePart } from '@/types'
import type { Context } from './context'
import type { Axis, Box, Check, Joint } from './types'
import { formatNumber } from '@/lib/format'
import { centerOfMass, GRAVITY, roleOf } from './context'
import { CONTACT_TOLERANCE_MM, extent, facingAxis, ownBox, thickness, thicknessAxis } from './geometry'
import { isTilted, ownDirection } from './rotation'

/** Serviceability limit for shelves: sag up to span / 250 is not noticed. */
const SAG_LIMIT = 250
/** Bending strength divided by this gives a safe working stress. */
const STRENGTH_FACTOR = 3
/** Share of the content load that stays on the shelf for years (drives creep). */
const PERMANENT_SHARE = 0.6

/** Horizontal push at the top (a person leaning or pulling) and a child's weight on an open door/drawer. */
const PUSH_N = 50
const CHILD_N = 220
/** Furniture taller than this should be tied to the wall (ASTM F2057). */
const ANTI_TIP_HEIGHT_MM = 686

const LOAD_LABELS = { light: 'leve', medium: 'média', heavy: 'pesada' } as const

interface Support {
  joint: Joint
  other: FurniturePart | null
  /** Resting on something below: carries load by contact, not by fasteners. */
  bearing: boolean
  /** Contact range along X and Z. */
  range: [Box['min'], Box['max']]
  axis: Axis | null
}

/** Sag, strength, fastener load and cantilever checks for every horizontal panel. */
export function checkHorizontalParts(ctx: Context, joints: Joint[]): Check[] {
  const checks: Check[] = []

  for (const part of ctx.parts) {
    const box = ctx.boxes.get(part.uid)!
    const role = roleOf(ctx, part)
    // Tubes and profiles are frame members, checked as beams and columns in frames.ts...
    if (ctx.specs.get(part.uid)!.isBar || facingAxis(part) !== 1 || role === 'door' || role === 'back' || role === 'drawer')
      continue
    if (extent(box, 0) < 250 && extent(box, 2) < 250)
      continue

    const supports = supportsOf(ctx, part, box, joints)
    if (supports.some(s => s.joint.b === 'floor'))
      continue

    const spanX = span(box, supports, 0)
    const spanZ = span(box, supports, 2)

    if (spanX !== null || spanZ !== null) {
      const along: Axis = spanX !== null && (spanZ === null || spanX <= spanZ) ? 0 : 2
      checks.push(...beam(ctx, part, box, supports, along, along === 0 ? spanX! : spanZ!))
      continue
    }

    // Lying on something from end to end, it neither spans nor sticks out...
    if (heldAtBothEnds(box, supports, 0) || heldAtBothEnds(box, supports, 2))
      continue

    const edge = supports.find(s => !s.bearing && s.axis !== null && coverage(box, s) >= 0.6)
    if (edge)
      checks.push(...cantilever(ctx, part, box, edge))
  }

  return mergeAlike(ctx, checks)
}

/** Identical shelves get one check listing all of them instead of one each. */
function mergeAlike(ctx: Context, checks: Check[]): Check[] {
  const merged = new Map<string, Check>()

  for (const check of checks) {
    const key = check.code === 'sag' ? `${check.level}|${check.metric}|${check.hint}` : check.id
    const existing = merged.get(key)

    if (!existing) {
      merged.set(key, { ...check })
      continue
    }

    existing.part_uids.push(...check.part_uids)
    const names = existing.part_uids.map(uid => `"${ctx.byUid.get(uid)!.name}"`)
    const list = `${names.slice(0, -1).join(', ')} e ${names.at(-1)}`
    existing.message = check.message
      .replace(`"${ctx.byUid.get(check.part_uids[0]!)!.name}"`, list)
      .replace(' deve envergar', ' devem envergar')
  }

  return [...merged.values()]
}

function supportsOf(ctx: Context, part: FurniturePart, box: Box, joints: Joint[]): Support[] {
  const supports: Support[] = []

  for (const j of joints) {
    if (!j.structural || (j.a !== part.uid && j.b !== part.uid))
      continue

    if (j.b === 'floor') {
      supports.push({ joint: j, other: null, bearing: true, range: [box.min, box.max], axis: null })
      continue
    }
    if (j.b === 'wall' || !j.contact)
      continue

    const other = ctx.byUid.get(j.a === part.uid ? j.b : j.a)!
    const otherBox = ctx.boxes.get(other.uid)!
    const { axis, patch } = j.contact

    if (axis === 1) {
      // Only what is underneath holds the panel up...
      if (Math.abs(otherBox.max[1] - box.min[1]) <= CONTACT_TOLERANCE_MM)
        supports.push({ joint: j, other, bearing: true, range: [patch.min, patch.max], axis: 1 })
      continue
    }

    supports.push({ joint: j, other, bearing: false, range: [patch.min, patch.max], axis })
  }

  return supports
}

/** Where the panel is held along `axis`, from its start. */
function heldIntervals(supports: Support[], axis: 0 | 2): Array<[number, number]> {
  return supports
    .filter(s => s.bearing || s.axis === axis)
    .map(s => [s.range[0][axis], s.range[1][axis]] as [number, number])
    .sort((a, b) => a[0] - b[0])
}

function heldAtBothEnds(box: Box, supports: Support[], axis: 0 | 2): boolean {
  const reach = Math.max(30, extent(box, axis) * 0.1)
  const intervals = heldIntervals(supports, axis)

  return intervals.length > 0
    && intervals[0]![0] <= box.min[axis] + reach
    && Math.max(...intervals.map(i => i[1])) >= box.max[axis] - reach
}

/**
 * Largest clear span along `axis` when the panel is held near both ends, or
 * null when one end is free (a cantilever) or nothing is left unsupported.
 */
function span(box: Box, supports: Support[], axis: 0 | 2): number | null {
  if (!heldAtBothEnds(box, supports, axis))
    return null

  const intervals = heldIntervals(supports, axis)

  let largest = 0
  let reached = intervals[0]![1]
  for (const [start, end] of intervals.slice(1)) {
    largest = Math.max(largest, start - reached)
    reached = Math.max(reached, end)
  }

  return largest > 0 ? largest : null
}

/** Share of the panel's length a support runs along. */
function coverage(box: Box, s: Support): number {
  const along: Axis = s.axis === 0 ? 2 : 0
  return (s.range[1][along] - s.range[0][along]) / extent(box, along)
}

/** Uniform load per mm of span (N/mm) on a strip `width` mm wide. */
function lineLoads(ctx: Context, part: FurniturePart, box: Box, width: number): { self: number, content: number } {
  const props = ctx.props.get(part.uid)!
  const area = extent(box, 0) * extent(box, 2)
  const contentPerMm2 = ctx.contentKg.get(part.uid)! * GRAVITY / area

  return {
    self: props.density * thickness(box) * 1e-9 * GRAVITY * width,
    content: contentPerMm2 * width,
  }
}

function beam(ctx: Context, part: FurniturePart, box: Box, supports: Support[], along: Axis, length: number): Check[] {
  const checks: Check[] = []
  const props = ctx.props.get(part.uid)!
  const width = extent(box, along === 0 ? 2 : 0)
  const h = thickness(box)
  const q = lineLoads(ctx, part, box, width)
  const sag = (hh: number, L: number) => {
    const inertia = (width * hh ** 3) / 12
    const factor = (5 * L ** 4) / (384 * props.elasticity * inertia)
    const self = q.self * (hh / h)
    return factor * self * (1 + props.creep) + factor * q.content * (1 + PERMANENT_SHARE * props.creep)
  }
  const deflection = sag(h, length)
  const limit = length / SAG_LIMIT
  const metric = `flecha ~${formatNumber(deflection, 1)} mm (limite ${formatNumber(limit, 1)} mm)`
  const load = LOAD_LABELS[ctx.input.load_profile]
  const backed = supports.some(s => s.other?.role === 'back')

  if (deflection > limit) {
    const thicker = [15, 18, 25, 30, 36].find(t => t > h && sag(t, length) <= limit)
    const maxSpan = Math.floor((length * (limit / deflection) ** (1 / 3)) / 10) * 10
    checks.push({
      id: `sag:${part.uid}`,
      level: 'warning',
      code: 'sag',
      title: 'Vai envergar com o tempo',
      message: `"${part.name}" (vão de ${formatNumber(length)} mm em ${props.label} ${formatNumber(h)} mm, carga ${load}) deve envergar ~${formatNumber(deflection, 1)} mm com o tempo${backed ? ' (o cálculo ignora a ajuda do fundo pregado, então é conservador)' : ''}.`,
      metric,
      hint: [
        thicker ? `use ${thicker} mm` : null,
        `reduza o vão para ~${formatNumber(maxSpan)} mm`,
        'ou cole uma testeira (reforço) de 40 mm na frente',
      ].filter(Boolean).join(', ').replace(/^./, c => c.toUpperCase()) + '.',
      part_uids: [part.uid],
    })
  }
  else {
    checks.push({
      id: `sag:${part.uid}`,
      level: 'info',
      code: 'sag',
      title: 'Flecha dentro do limite',
      message: `"${part.name}": vão de ${formatNumber(length)} mm com carga ${load}.`,
      metric,
      part_uids: [part.uid],
    })
  }

  const moment = ((q.self + q.content) * length ** 2) / 8
  const stress = moment / ((width * h ** 2) / 6)
  const allowed = props.strength / STRENGTH_FACTOR
  if (stress > allowed) {
    checks.push({
      id: `bending:${part.uid}`,
      level: 'error',
      code: 'bending',
      title: 'Pode quebrar',
      message: `"${part.name}" fica com tensão de ${formatNumber(stress, 1)} MPa; o seguro para ${props.label} é ~${formatNumber(allowed, 1)} MPa.`,
      metric: `${formatNumber(stress, 1)} MPa / ${formatNumber(allowed, 1)} MPa`,
      hint: 'Aumente a espessura, reduza o vão ou adicione um apoio no meio.',
      part_uids: [part.uid],
    })
  }

  // Each end that hangs on fasteners (not resting on something) takes half the load...
  const reaction = ((q.self + q.content) * length) / 2
  for (const s of supports.filter(s => !s.bearing && s.axis === along)) {
    const check = fastenerLoad(ctx, part, s, reaction)
    if (check)
      checks.push(check)
  }

  return checks
}

function fastenerLoad(ctx: Context, part: FurniturePart, s: Support, force: number): Check | null {
  const { fastener } = s.joint
  const capacity = fastener ? ctx.standards.hardware.shear(fastener.kind, fastener.size) : 0
  if (!fastener || !capacity || !fastener.quantity)
    return null

  const receiving = ctx.props.get(s.joint.b === part.uid ? part.uid : (s.joint.b as string))!
  const count = fastener.quantity
  const perFastener = force / count
  const limit = capacity * (s.joint.method === 'screws' ? receiving.screwHolding || 1 : 1)

  if (perFastener <= limit)
    return null

  return {
    id: `joint-load:${s.joint.id}`,
    level: 'error',
    code: 'joint_load',
    title: 'Fixação sobrecarregada',
    message: `Os ${count} itens que prendem "${part.name}" em "${s.other?.name}" levam ~${formatNumber(perFastener / GRAVITY, 1)} kgf cada; o limite estimado é ${formatNumber(limit / GRAVITY, 1)} kgf.`,
    metric: `${formatNumber(perFastener / GRAVITY, 1)} kgf / ${formatNumber(limit / GRAVITY, 1)} kgf`,
    hint: 'Apoie a peça por baixo (sarrafo, travessa) ou use mais fixações com cola.',
    part_uids: [part.uid],
  }
}

/** A panel held along a single edge: the fasteners are pulled out by the bending moment. */
function cantilever(ctx: Context, part: FurniturePart, box: Box, s: Support): Check[] {
  const along: Axis = s.axis === 0 ? 0 : 2
  const length = extent(box, along)
  const width = extent(box, along === 0 ? 2 : 0)
  const h = thickness(box)
  const q = lineLoads(ctx, part, box, width)
  const load = (q.self + q.content) * length
  const moment = (load * length) / 2
  const { fastener } = s.joint
  const count = fastener?.quantity ?? 0
  const kg = load / GRAVITY

  if (!['screws', 'dowels', 'nails'].includes(s.joint.method) || !fastener || !count)
    return []

  // Screws sit mid-thickness; the panel pivots on its bottom edge...
  const pull = moment / (h / 2)
  // Glued dowels and nails are taken for screws, as nobody rates how hard they are to pull out...
  const { hardware } = ctx.standards
  const holding = hardware.tension(fastener.kind, fastener.size) || hardware.tension('screw')
  const capacity = count * holding * ctx.props.get(part.uid)!.screwHolding

  if (pull <= capacity) {
    return [{
      id: `cantilever:${part.uid}`,
      level: 'info',
      code: 'cantilever',
      title: 'Balanço dentro do limite',
      message: `"${part.name}" fica em balanço (${formatNumber(length)} mm) presa só em "${s.other?.name}".`,
      metric: `arrancamento ${formatNumber(pull / GRAVITY)} kgf / ${formatNumber(capacity / GRAVITY)} kgf`,
      part_uids: [part.uid],
    }]
  }

  return [{
    id: `cantilever:${part.uid}`,
    level: 'error',
    code: 'cantilever',
    title: 'Peça em balanço vai soltar',
    message: `"${part.name}" fica em balanço (${formatNumber(length)} mm) presa só pela borda em "${s.other?.name}". Com ~${formatNumber(kg)} kg em cima, os ${count} parafusos seriam arrancados com ~${formatNumber(pull / GRAVITY)} kgf no total (aguentam ~${formatNumber(capacity / GRAVITY)} kgf).`,
    metric: `${formatNumber(pull / GRAVITY)} kgf / ${formatNumber(capacity / GRAVITY)} kgf`,
    hint: 'Use suporte invisível (barra roscada), mãos-francesas por baixo, ou apoie a peça em laterais.',
    part_uids: [part.uid],
  }]
}

/** Tipping forward for furniture that only stands on the floor. */
export function checkTipping(ctx: Context): Check[] {
  if (ctx.input.mounting !== 'floor' || !ctx.parts.length)
    return []

  const onFloor = ctx.parts.map(p => ctx.boxes.get(p.uid)!).filter(b => b.min[1] <= CONTACT_TOLERANCE_MM)
  if (!onFloor.length)
    return []

  const { kg, at } = centerOfMass(ctx, false)
  const pivot = Math.max(...onFloor.map(b => b.max[2]))
  const restoring = kg * GRAVITY * (pivot - at[2])
  const height = ctx.bounds.max[1]
  const push = PUSH_N * height
  const tall = height > ANTI_TIP_HEIGHT_MM
  const checks: Check[] = []

  // The push test is meant for tall pieces; a low cabinet is only at risk with a door or drawer open...
  if (tall && restoring < push) {
    checks.push({
      id: 'tipping-push',
      level: 'error',
      code: 'tipping',
      title: 'Tomba com um empurrão',
      message: `Um empurrão de ~${formatNumber(PUSH_N / GRAVITY)} kgf no topo já tomba o móvel para a frente (${formatNumber(kg)} kg, ${formatNumber(height)} mm de altura).`,
      metric: `fator de segurança ${formatNumber(restoring / push, 2)} (mínimo 1)`,
      hint: 'Fixe na parede ("Chão + parede") ou aumente a profundidade da base.',
      part_uids: [],
    })
    return checks
  }

  const reach = openingReach(ctx)
  if (reach) {
    const overturn = CHILD_N * (ctx.bounds.max[2] + reach.mm - pivot)
    if (restoring < overturn) {
      checks.push({
        id: 'tipping-open',
        level: 'warning',
        code: 'tipping',
        title: 'Tomba com peso na frente',
        message: `Com ${reach.what} aberta e ~${formatNumber(CHILD_N / GRAVITY)} kg apoiados na ponta (ex.: uma criança), o móvel tomba.`,
        metric: `fator de segurança ${formatNumber(restoring / overturn, 2)} (mínimo 1)`,
        hint: 'Fixe na parede com dispositivo anti-tombamento ("Chão + parede").',
        part_uids: [],
      })
      return checks
    }
  }

  // Tables and other deep, low pieces don't tip; tall narrow ones (and anything with doors or drawers) should be tied...
  const narrow = extent(ctx.bounds, 2) < height / 2
  if (tall && (narrow || reach)) {
    checks.push({
      id: 'anti-tip',
      level: 'warning',
      code: 'anti_tip',
      title: 'Prenda na parede',
      message: `Com ${formatNumber(height)} mm de altura, o recomendado é prender o móvel na parede (anti-tombamento), mesmo estável no cálculo.`,
      metric: `fator de segurança ${formatNumber(restoring / push, 2)}`,
      hint: 'Mude a fixação para "Chão + parede" para prever as cantoneiras.',
      part_uids: [],
    })
  }
  else {
    checks.push({
      id: 'stability',
      level: 'info',
      code: 'tipping',
      title: 'Estável no chão',
      message: reach
        ? `Não tomba com ~${formatNumber(CHILD_N / GRAVITY)} kg apoiados na ponta de ${reach.what} aberta.`
        : 'Baixo e sem portas ou gavetas: sem risco relevante de tombar.',
      part_uids: [],
    })
  }

  return checks
}

/** How far an open door or pulled-out drawer reaches past the front. */
function openingReach(ctx: Context): { mm: number, what: string } | null {
  let best: { mm: number, what: string } | null = null

  for (const part of ctx.parts) {
    const box = ctx.boxes.get(part.uid)!
    const role = roleOf(ctx, part)
    const candidate = role === 'door'
      ? { mm: Math.max(extent(box, 0), extent(box, 2)), what: 'a porta' }
      : role === 'drawer' && thicknessAxis(box) === 1
        ? { mm: extent(box, 2) * (2 / 3), what: 'a gaveta' }
        : null

    if (candidate && (!best || candidate.mm > best.mm))
      best = candidate
  }

  return best
}

/** A thick upright panel facing the front, wide and tall enough to do what a back does. */
function braces(ctx: Context, part: FurniturePart): boolean {
  const box = ctx.boxes.get(part.uid)!
  return part.role === 'structure'
    && !ctx.specs.get(part.uid)!.isBar
    && facingAxis(part) === 2
    && extent(box, 0) >= extent(ctx.bounds, 0) * 0.6
    && extent(box, 1) >= extent(ctx.bounds, 1) * 0.5
}

/** A tilted part running diagonally across a good stretch of the front: it closes the triangle a back would. */
function isDiagonal(ctx: Context, part: FurniturePart): boolean {
  if (!isTilted(part))
    return false

  const box = ownBox(part)
  const longest = ([0, 1, 2] as Axis[]).reduce((a, b) => (extent(box, b) > extent(box, a) ? b : a))
  const [x, y] = ownDirection(part, longest).map(d => Math.abs(d) * extent(box, longest)) as [number, number]

  return x >= extent(ctx.bounds, 0) * 0.3 && y >= extent(ctx.bounds, 1) * 0.2
}

/** Tall carcasses with no back or wall tie can rack into a parallelogram. */
export function checkRacking(ctx: Context): Check[] {
  const sides = ctx.parts.filter((p) => {
    const box = ctx.boxes.get(p.uid)!
    return p.role === 'structure' && !ctx.specs.get(p.uid)!.isBar && facingAxis(p) === 0 && extent(box, 1) > 400
  })

  if (sides.length < 2 || ctx.parts.some(p => p.role === 'back' || braces(ctx, p) || isDiagonal(ctx, p)))
    return []

  return [{
    id: 'racking',
    level: 'warning',
    code: 'racking',
    title: 'Sem travamento',
    message: 'Não há fundo: empurrado de lado, o móvel pode "sambar" (deformar em paralelogramo).',
    hint: 'Adicione um fundo de MDF 3–6 mm pregado (função "Fundo") ou travessas nos cantos de trás; uma mão-francesa inclinada também trava.',
    part_uids: sides.map(p => p.uid),
  }]
}
