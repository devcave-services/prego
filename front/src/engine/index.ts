import type { FurniturePart, Material } from '@/types'
import type { Context } from './context'
import type { Collision } from './geometry'
import type { ManualFixing } from './manual'
import type { AnalysisSettings } from './settings'
import type { Analysis, AnalysisInput, Check, FastenerKind, FastenerLine, Joint } from './types'
import { centerOfMass, createContext, fmt } from './context'
import { designDoors } from './doors'
import { designDrawers } from './drawers'
import { checkGaps } from './gaps'
import { findContacts } from './geometry'
import { addLines, JointDesigner } from './joints'
import { FixingDesigner, withFixings } from './manual'
import { isTilted } from './rotation'
import { checkCuts } from './solid'
import { checkFrames } from './frames'
import { checkHorizontalParts, checkRacking, checkTipping } from './structure'
import { designSupports } from './supports'

export type * from './types'
export type { AnalysisSettings, GapSettings } from './settings'
export type { ManualFixing } from './manual'
export { FixingDesigner } from './manual'
export { analysisSettings } from './settings'
export { RULES } from './rules'
export { STRATEGIES } from './joints'
export { ownBox, partBox, snapOffset } from './geometry'
export { PartSolid, steepestAngle } from './solid'
export { defaultHingeLimit, EDGE_LABELS, hingeEdges, swing } from './doors'

const KIND_ORDER: FastenerKind[] = ['screw', 'minifix', 'bolt', 'nut', 'rivet', 'weld', 'nail', 'dowel', 'pin', 'hinge', 'stay', 'slide', 'bracket', 'wall_anchor']
const LEVEL_ORDER = { error: 0, warning: 1, info: 2 } as const

/**
 * Works out how the parts are joined (screws, nails, dowels, hinges, slides,
 * wall anchors), whether everything is held by the floor or the wall, and a set
 * of simplified structural checks. Pure and synchronous: it takes well under a
 * millisecond for typical furniture, so it runs on every edit.
 */
export function analyzeFurniture(input: AnalysisInput, materials: Map<number, Material>, settings: AnalysisSettings): Analysis {
  const ctx = createContext(input, materials, settings)
  const { contacts, collisions } = findContacts(ctx.parts)
  const doors = designDoors(ctx, contacts)
  const drawers = designDrawers(ctx, contacts)
  const supports = designSupports(ctx)
  const designer = new JointDesigner(ctx)
  const fixings = new FixingDesigner(ctx).designAll()
  const joints: Joint[] = withFixings([
    ...contacts.map(c => designer.design(c)),
    ...doors.joints,
    ...drawers.joints,
    ...supports.joints,
  ], fixings, ctx.overrides)

  const gapChecks = checkGaps(ctx, [...doors.fronts, ...drawers.fronts])
  const measured = new Set(gapChecks.map(c => pairKey(c.part_uids)))
  const supported = reachable(ctx, joints, supports.grounded)
  const checks: Check[] = [
    ...collisions.map(collisionCheck),
    ...checkCuts(ctx.parts),
    ...fixings.filter(f => f.level !== 'ok').map(fixingCheck),
    ...supports.checks,
    ...floating(ctx, joints, supported, [...doors.checks, ...drawers.checks]),
    ...doors.checks,
    ...drawers.checks,
    ...gapChecks,
    // A gap already measured explains the touching parts better...
    ...jointChecks(ctx, joints).filter(c => !measured.has(pairKey(c.part_uids))),
    ...checkHorizontalParts(ctx, joints),
    ...checkFrames(ctx, joints),
    ...checkTipping(ctx),
    ...checkRacking(ctx),
  ].sort((a, b) => LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level])

  // The ones that hold nothing still have to be bought...
  const loose = fixings.filter(f => !f.pairs.length || f.level === 'error')
  const fasteners = aggregate(joints, loose.flatMap(f => f.lines))
  const empty = centerOfMass(ctx, false)

  return {
    joints,
    mechanisms: [...doors.mechanisms, ...drawers.mechanisms],
    rails: drawers.rails,
    fasteners,
    fixings,
    checks,
    supported,
    partLevels: partLevels(checks),
    stats: {
      weight_kg: empty.kg,
      content_kg: [...ctx.contentKg.values()].reduce((sum, kg) => sum + kg, 0),
      center_of_mass: empty.at,
      fasteners: fasteners.reduce((sum, l) => sum + l.quantity, 0),
    },
  }
}

/** Tilted, a square end only touches with a corner. */
const TRIM_HINT = 'Selecione a peça inclinada e use "Ajustar pontas às vizinhas" (aba Peça): as pontas vão até as vizinhas e são cortadas no ângulo certo para assentar.'

function pairKey(uids: string[]): string {
  return [...uids].sort().join('|')
}

/** Parts connected to the floor or wall through structural joints. */
function reachable(ctx: Context, joints: Joint[], grounded: Set<string>): Set<string> {
  const links = new Map<string, string[]>(ctx.parts.map(p => [p.uid, []]))

  for (const j of joints) {
    if (!j.structural || j.b === 'floor' || j.b === 'wall')
      continue
    links.get(j.a)?.push(j.b)
    links.get(j.b)?.push(j.a)
  }

  const seen = new Set(grounded)
  const queue = [...grounded]
  while (queue.length) {
    for (const next of links.get(queue.pop()!) ?? []) {
      if (!seen.has(next)) {
        seen.add(next)
        queue.push(next)
      }
    }
  }

  return seen
}

function floating(ctx: Context, joints: Joint[], supported: Set<string>, explained: Check[]): Check[] {
  const loose = ctx.parts.filter(p => !supported.has(p.uid) && !explained.some(c => c.level === 'error' && c.part_uids.includes(p.uid)))
  if (!loose.length)
    return []

  const anchor = { floor: 'ao chão', wall: 'à parede', floor_wall: 'ao chão nem à parede' }[ctx.input.mounting]
  const groups = components(loose, joints)

  return groups.map((group) => {
    const touches = joints.some(j => group.some(p => j.a === p.uid || j.b === p.uid))
    const [first] = group

    return {
      id: `floating:${first!.uid}`,
      level: 'error' as const,
      code: 'floating' as const,
      title: group.length === 1 ? 'Peça solta' : 'Conjunto solto',
      message: group.length === 1
        ? `"${first!.name}" ${touches ? 'só encosta em peças que não estão presas' : 'não encosta em nenhuma peça'} e não está presa ${anchor}.`
        : `${describe(group)} formam um conjunto que não está preso ${anchor}.`,
      hint: group.length === 1 && isTilted(first!)
        ? TRIM_HINT
        : 'Encoste a peça em outra já presa (a junta é criada sozinha), ou no chão/parede conforme a fixação do móvel.',
      part_uids: group.map(p => p.uid),
    }
  })
}

function components(parts: FurniturePart[], joints: Joint[]): FurniturePart[][] {
  const uids = new Set(parts.map(p => p.uid))
  const seen = new Set<string>()
  const groups: FurniturePart[][] = []

  for (const start of parts) {
    if (seen.has(start.uid))
      continue

    const group: FurniturePart[] = []
    const queue = [start]
    seen.add(start.uid)

    while (queue.length) {
      const part = queue.pop()!
      group.push(part)

      for (const j of joints) {
        if (!j.structural || (j.a !== part.uid && j.b !== part.uid))
          continue
        const other = j.a === part.uid ? j.b : j.a
        if (uids.has(other) && !seen.has(other)) {
          seen.add(other)
          queue.push(parts.find(p => p.uid === other)!)
        }
      }
    }

    groups.push(group)
  }

  return groups
}

function collisionCheck(c: Collision): Check {
  return {
    id: `collision:${c.a.uid}|${c.b.uid}`,
    level: 'error',
    code: 'collision',
    title: 'Peças sobrepostas',
    message: `"${c.a.name}" e "${c.b.name}" ocupam o mesmo espaço (${c.overlap.map(o => fmt(o)).join(' × ')} mm).`,
    hint: isTilted(c.a) || isTilted(c.b) ? TRIM_HINT : 'Mova ou redimensione uma delas. Encostadas, sem sobrepor, viram uma junta.',
    part_uids: [c.a.uid, c.b.uid],
  }
}

function fixingCheck(f: ManualFixing): Check {
  return {
    id: `fixing:${f.uid}`,
    level: f.level === 'error' ? 'error' : 'warning',
    code: 'fixing',
    title: f.title,
    message: `${f.spec}: ${f.notes.filter(n => !n.startsWith('Prende "') || f.level === 'error').join(' ')}`,
    part_uids: f.part_uids,
  }
}

/** Joints that work but deserve attention: thin edges, butt joints, short screws, rubbing drawers. */
function jointChecks(ctx: Context, joints: Joint[]): Check[] {
  return joints
    .filter(j => j.level === 'warning' && j.method !== 'manual' && j.b !== 'floor' && j.b !== 'wall')
    .map((j) => {
      const a = ctx.byUid.get(j.a)!
      const b = ctx.byUid.get(j.b)!
      const code = j.method === 'brackets'
        ? 'thin_edge'
        : j.method === 'dowels'
          ? 'butt_joint'
          : j.method === 'screws'
            ? 'short_screw'
            : j.method === 'glue' && j.contact?.miter ? 'butt_joint'
            : a.role === 'door' ? 'door_gap' : 'drawer_rub'
      const titles = {
        thin_edge: 'Borda fina para parafuso',
        butt_joint: 'Emenda topo a topo',
        short_screw: 'Parafuso curto',
        door_gap: 'Portas sem folga',
        drawer_rub: 'Gaveta raspando',
      } as const

      return {
        id: `joint:${j.id}`,
        level: 'warning' as const,
        code,
        title: code === 'butt_joint' && j.contact?.miter ? 'Canto em ângulo frágil' : titles[code],
        message: `"${a.name}" × "${b.name}": ${j.notes.at(-1)}`,
        part_uids: [a.uid, b.uid],
      }
    })
}

function aggregate(joints: Joint[], others: FastenerLine[]): FastenerLine[] {
  const lines = new Map<string, FastenerLine>()

  for (const j of joints)
    addLines(lines, [...(j.fastener ? [j.fastener] : []), ...j.extras])
  addLines(lines, others)

  return [...lines.values()].sort((a, b) =>
    KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || a.spec.localeCompare(b.spec, 'pt-BR', { numeric: true }))
}

function partLevels(checks: Check[]): Map<string, 'warning' | 'error'> {
  const levels = new Map<string, 'warning' | 'error'>()

  for (const check of checks) {
    if (check.level === 'info')
      continue
    for (const uid of check.part_uids) {
      if (levels.get(uid) !== 'error')
        levels.set(uid, check.level)
    }
  }

  return levels
}

function describe(parts: FurniturePart[]): string {
  const names = parts.slice(0, 2).map(p => `"${p.name}"`).join(' e ')
  return parts.length > 2 ? `${names} (+${parts.length - 2})` : names
}
