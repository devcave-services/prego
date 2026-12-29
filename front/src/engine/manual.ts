import type { Context } from './context'
import type { SizeChoice } from './joints/FastenerPicker'
import type { AnalysisSettings } from './settings'
import type { AnalysisInput, FastenerLine, FastenerMarker, Joint, Level, Vec3 } from './types'
import type { MaterialSpec } from '@/domain/material'
import type { FurniturePart, Material, PartFastener } from '@/types'
import { faceAxes, fastenerDirection, fastenerPoint, jointKey } from '@/domain/furniture'
import { createContext, fmt, isMoving } from './context'
import { extent, ownBox, thickness, thicknessAxis } from './geometry'
import { boltLine, dowelLine, nailLine, nutLine, rivetLine, screwLine, selfDrillingLine, weldLine } from './joints/hardwareLines'
import { joint } from './joints/JointSite'
import { ownDirection, toOwnFrame } from './rotation'
import { along, dot, PartSolid } from './solid'

/** Parts this far apart still count as one stack for a fastener (mm). */
const GAP_MM = 1.5
/** A bead reaches parts this close to where it's laid (mm). */
const WELD_REACH_MM = 3
const WELD_BEAD_MM = 30
const MAX_BOLT_MM = 400

/** A fastener the user placed, sized and checked against what it actually goes through. */
export interface ManualFixing {
  uid: string
  part_uid: string
  kind: PartFastener['kind']
  spec: string
  diameter_mm: number
  length_mm: number
  marker: FastenerMarker
  lines: FastenerLine[]
  /** Pairs of parts it holds together, in the order it goes through them. */
  pairs: Array<[string, string]>
  /** Everything it crosses or touches, starting with its own part. */
  part_uids: string[]
  level: Exclude<Level, 'info'>
  title: string
  notes: string[]
}

/** One part along the fastener's path. */
interface Layer {
  part: FurniturePart
  spec: MaterialSpec
  enter: number
  leave: number
}

/**
 * Follows every hand-placed fastener from its head into the furniture: which
 * parts it crosses, what size it needs and whether it holds anything.
 */
export class FixingDesigner {
  private readonly ctx: Context
  private readonly solids: Map<string, PartSolid>

  constructor(ctx: Context) {
    this.ctx = ctx
    this.solids = new Map(ctx.parts.map(p => [p.uid, new PartSolid(p)]))
  }

  /** For trying out a fastener before it's placed, with the furniture as it is. */
  static for(input: AnalysisInput, materials: Map<number, Material>, settings: AnalysisSettings): FixingDesigner {
    return new FixingDesigner(createContext(input, materials, settings))
  }

  designAll(): ManualFixing[] {
    return this.ctx.parts.flatMap(part => (part.fasteners ?? []).map(f => this.design(part, f)))
  }

  design(host: FurniturePart, fastener: PartFastener): ManualFixing {
    const start = fastenerPoint(host, fastener)
    const direction = fastenerDirection(host, fastener.face)
    const fixing = fastener.kind === 'weld'
      ? this.weld(host, fastener, start)
      : this.driven(host, fastener, start, direction)

    const locked = fixing.pairs.flat().map(uid => this.ctx.byUid.get(uid)!).find(p => isMoving(this.ctx, p))
    if (locked && fixing.pairs.some(([a, b]) => this.moves(a, b))) {
      fixing.level = 'error'
      fixing.title = 'Fixação trava a peça móvel'
      fixing.notes.unshift(`Prende "${locked.name}", que deveria abrir. Tire a fixação ou mude a peça de lugar.`)
    }

    return fixing
  }

  /** Whether the two parts move relative to each other (a door and its carcass). */
  private moves(a: string, b: string): boolean {
    const [pa, pb] = [this.ctx.byUid.get(a)!, this.ctx.byUid.get(b)!]
    const [ma, mb] = [this.ctx.movingOf.get(a), this.ctx.movingOf.get(b)]
    if (ma || mb)
      return ma !== mb
    // Without a mechanism, two drawer parts belong together and two doors don't...
    return isMoving(this.ctx, pa) !== isMoving(this.ctx, pb) || (pa.role === 'door' && pb.role === 'door')
  }

  private driven(host: FurniturePart, fastener: PartFastener, start: Vec3, direction: Vec3): ManualFixing {
    const layers = this.layers(host, start, direction)
    const [first, second] = layers
    const notes: string[] = []
    let title = ''
    let level: ManualFixing['level'] = 'ok'
    const warn = (heading: string, note: string, severity: 'warning' | 'error' = 'warning') => {
      if (level === 'ok' || (level === 'warning' && severity === 'error')) {
        level = severity
        title = heading
      }
      notes.push(note)
    }

    const auto = this.size(fastener.kind, layers)
    const diameter = fastener.diameter_mm ?? auto.diameter
    const length = fastener.length_mm ?? auto.length
    const seam = first?.leave ?? 0
    const from = fastener.kind === 'dowel' ? seam - length / 2 : first?.enter ?? 0
    const to = from + length
    // A blind rivet or a bolt holds what it goes right through; the others need some bite...
    const bite = fastener.kind === 'screw' || fastener.kind === 'nail' ? 5 : 1
    const held = layers.filter((l, i) => i === 0 || to >= l.enter + Math.min(bite, l.spec.isBar ? l.spec.wall : (l.leave - l.enter) / 2))
    const last = held.at(-1)

    if (!first) {
      warn('Fixação fora da peça', `Neste ponto "${host.name}" foi cortada em ângulo: não há material para prender.`)
    }
    else if (held.length < 2) {
      warn('Fixação sem par', second
        ? `Com ${fmt(length)} mm não chega em "${second.part.name}": precisa de mais de ${fmt(second.enter - first.enter)} mm.`
        : `Só atravessa "${host.name}": não há outra peça atrás deste ponto.`)
    }
    else {
      notes.push(`Prende ${held.map(l => `"${l.part.name}"`).join(' + ')}.`)
    }

    for (const l of held) {
      if (l.spec.isGlass)
        warn('Fixação em vidro', `"${l.part.name}" é de vidro: não dá para furar em obra. Use silicone ou suporte próprio.`, 'error')
    }

    if (last && held.length > 1) {
      const end = last.leave
      const grip = end - first!.enter
      if (fastener.kind === 'bolt') {
        if (length < grip + diameter)
          warn('Parafuso curto', `M${fmt(diameter)} × ${fmt(length)} é curto para ${fmt(grip)} mm de aperto: falta rosca para a porca.`)
        else
          notes.push(`Furo passante de ${fmt(diameter + 1)} mm; aperto de ${fmt(grip)} mm.`)
      }
      else if (fastener.kind === 'rivet') {
        if (held.some(l => !l.spec.isMetal))
          warn('Rebite em madeira', 'Rebite de repuxo precisa de metal dos dois lados: em madeira ele não segura.')
        else if (auto.length > this.ctx.picker.longestRivet && !fastener.length_mm)
          warn('Rebite não alcança', `São ${fmt(auto.length)} mm de aperto: rebite comum vai até ${this.ctx.picker.longestRivet} mm. Use parafuso com porca.`)
      }
      else if (to > end + 0.1) {
        warn('Fixação atravessa', `Com ${fmt(length)} mm, a ponta sai ${fmt(to - end, 1)} mm do outro lado de "${last.part.name}".`)
      }
      if (fastener.kind === 'dowel' && held.some(l => l.spec.isMetal))
        warn('Cavilha em metal', 'Cavilha só funciona colada em madeira.')
      if (fastener.kind === 'dowel' && from < first!.enter)
        warn('Cavilha comprida', `A cavilha de ${fmt(length)} mm não cabe na espessura de "${host.name}".`)
      if (fastener.kind === 'nail' && held.some(l => l.spec.isMetal))
        warn('Prego em metal', 'Prego não entra em metal: use parafuso, rebite ou solda.')

      const tight = held.find(l => l.spec.isWood && this.edgeRoom(l.part, start, direction) < diameter * 1.5)
      if (tight)
        warn('Fixação perto da borda', `Fica a ${fmt(this.edgeRoom(tight.part, start, direction), 1)} mm da borda de "${tight.part.name}": pode rachar. Afaste para pelo menos ${fmt(diameter * 1.5)} mm ou use um mais fino.`)
    }

    const line = this.line(fastener.kind, { diameter, length }, held.length > 1 && held[1]!.spec.isMetal)
    const marker: FastenerMarker = { kind: fastener.kind, radius: diameter / 2, head: along(start, direction, from), tip: along(start, direction, to) }

    return {
      uid: fastener.uid,
      part_uid: host.uid,
      kind: fastener.kind,
      spec: line.spec,
      diameter_mm: diameter,
      length_mm: length,
      marker,
      lines: [line, ...(fastener.kind === 'bolt' ? [nutLine(diameter, 1)] : [])],
      pairs: held.slice(1).map((l, i) => [held[i]!.part.uid, l.part.uid]),
      part_uids: held.length ? held.map(l => l.part.uid) : [host.uid],
      level,
      title,
      notes,
    }
  }

  private weld(host: FurniturePart, fastener: PartFastener, start: Vec3): ManualFixing {
    const length = fastener.length_mm ?? WELD_BEAD_MM
    const near = (uid: string, p: Vec3) => this.solids.get(uid)!.faces.every(f => dot(f.plane.normal, p) - f.plane.offset <= WELD_REACH_MM)
    const others = this.ctx.parts.filter(p => p.uid !== host.uid && near(p.uid, start))
    const metal = [host, ...others].filter(p => this.ctx.specs.get(p.uid)!.isMetal)
    const joined = others.filter(p => metal.includes(p))
    // The bead follows the seam: whichever way stays beside the other part...
    const axis = faceAxes(fastener.face)
      .map((a) => {
        const step = along([0, 0, 0], ownDirection(host, a), length / 2)
        const beside = [1, -1].filter(s => joined.some(p => near(p.uid, along(start, step, s)))).length
        return { step, beside }
      })
      .sort((a, b) => b.beside - a.beside)[0]!
    const hostMetal = metal.includes(host)
    const holds = hostMetal && joined.length > 0
    const line = weldLine(1)

    return {
      uid: fastener.uid,
      part_uid: host.uid,
      kind: 'weld',
      spec: line.spec,
      diameter_mm: fastener.diameter_mm ?? 3,
      length_mm: length,
      marker: { kind: 'weld', radius: (fastener.diameter_mm ?? 3) / 2, head: along(start, axis.step, -1), tip: along(start, axis.step, 1) },
      lines: [line],
      pairs: holds ? joined.map(p => [host.uid, p.uid]) : [],
      part_uids: [host.uid, ...(holds ? joined : others).map(p => p.uid)],
      level: holds ? 'ok' : hostMetal && !others.length ? 'warning' : 'error',
      title: holds ? '' : hostMetal && !others.length ? 'Solda sem par' : 'Solda sem metal',
      notes: [holds
        ? `Cordão de ${fmt(length)} mm entre "${host.name}" e ${joined.map(p => `"${p.name}"`).join(' e ')}.`
        : hostMetal && !others.length
          ? 'Nenhuma peça encosta neste ponto: ponha o cordão no encontro das duas.'
          : 'Solda só une metal com metal.'],
    }
  }

  /** The parts the line goes through one after the other, without air between them. */
  private layers(host: FurniturePart, start: Vec3, direction: Vec3): Layer[] {
    const layer = (part: FurniturePart): Layer[] => {
      const crossing = this.solids.get(part.uid)!.crossing(start, direction)
      return crossing ? [{ part, spec: this.ctx.specs.get(part.uid)!, enter: crossing[0], leave: crossing[1] }] : []
    }
    const [first] = layer(host)
    if (!first || first.leave - Math.max(0, first.enter) < 0.5)
      return []

    const rest = this.ctx.parts.filter(p => p.uid !== host.uid).flatMap(layer).sort((a, b) => a.enter - b.enter)
    const stack = [first]
    for (const next of rest) {
      const end = stack.at(-1)!.leave
      if (Math.abs(next.enter - end) <= GAP_MM && next.leave > end)
        stack.push(next)
    }

    return stack
  }

  private size(kind: PartFastener['kind'], layers: Layer[]): SizeChoice {
    const [first, second] = layers
    const through = first ? first.leave - first.enter : 15
    const depth = second ? second.leave - second.enter : 0
    const { picker } = this.ctx

    switch (kind) {
      case 'bolt': {
        const grip = first ? layers.at(-1)!.leave - first.enter : through
        const bolt = picker.bolt(grip, Math.min(...layers.map(l => l.leave - l.enter), Infinity))
        return { diameter: bolt.diameter, length: Math.min(bolt.length, MAX_BOLT_MM) }
      }
      case 'rivet':
        return picker.rivet(through + (second ? this.skin(second) : 0) + 4)
      case 'nail':
        return picker.nail(through + 12)
      case 'dowel': {
        const thinnest = Math.min(...layers.slice(0, 2).map(l => thickness(ownBox(l.part))), Infinity)
        const room = Math.min(through, second ? depth : through) - 2
        return { diameter: thinnest >= 15 ? 8 : 6, length: room >= 15 ? 30 : Math.max(10, Math.floor((room * 2) / 5) * 5) }
      }
      case 'weld':
        return { diameter: 3, length: WELD_BEAD_MM }
      case 'screw':
        break
    }

    if (second?.spec.isMetal)
      return picker.selfDrillingScrew(through + this.skin(second) + 6)
    if (second && first!.spec.isMetal) {
      const short = picker.metalToWoodScrew(through, depth)
      return short.length >= through + 12 ? short : picker.longScrew(through + 20, through + depth - 2)
    }

    const receiver = second && ownBox(second.part)
    const axis = receiver ? thicknessAxis(receiver) : 0
    const alongThickness = second && Math.abs(depth - extent(receiver!, axis)) < 0.5
    const { diameter, length } = picker.screw(through, second ? depth : 30, receiver && !alongThickness ? extent(receiver, axis) : Infinity)

    return length > through + 5 ? { diameter, length } : picker.longScrew(through + Math.min(20, Math.max(5, depth - 3)))
  }

  /** Metal a fastener has to drill before it holds: the wall of a tube, or the whole sheet. */
  private skin(layer: Layer): number {
    return layer.spec.isBar ? Math.min(layer.spec.wall, layer.leave - layer.enter) : layer.leave - layer.enter
  }

  private edgeRoom(part: FurniturePart, start: Vec3, direction: Vec3): number {
    const box = ownBox(part)
    const at = toOwnFrame(part, start)
    const across = ([0, 1, 2] as const).filter(a => Math.abs(dot(direction, ownDirection(part, a))) < 1e-6)

    return Math.min(...across.map(a => Math.min(at[a] - box.min[a], box.max[a] - at[a])))
  }

  private line(kind: PartFastener['kind'], { diameter, length }: SizeChoice, intoMetal: boolean): FastenerLine {
    switch (kind) {
      case 'screw': return intoMetal ? selfDrillingLine(diameter, length, 1) : screwLine(diameter, length, 1)
      case 'bolt': return boltLine(diameter, length, 1)
      case 'rivet': return rivetLine(diameter, length, 1)
      case 'nail': return nailLine(length, 1)
      case 'dowel': return dowelLine(diameter, length, 1)
      case 'weld': return weldLine(1)
    }
  }
}

const LEVELS: Level[] = ['ok', 'info', 'warning', 'error']
const worst = (levels: Level[]) => levels.reduce((a, b) => (LEVELS.indexOf(b) > LEVELS.indexOf(a) ? b : a), 'ok')

/**
 * The joints once the hand-placed fasteners are in: on a pair the user fixed by
 * hand they take the place of the automatic ones, unless a method was picked for
 * that joint too, and then both hold it. Each fastener is counted once.
 */
export function withFixings(joints: Joint[], fixings: ManualFixing[], overrides: Context['overrides']): Joint[] {
  const picked = new Set(overrides.filter(o => o.method && o.method !== 'none').map(o => o.key))
  const byPair = new Map<string, ManualFixing[]>()
  for (const f of fixings) {
    if (f.level === 'error')
      continue
    for (const [a, b] of f.pairs)
      byPair.set(jointKey(a, b), [...(byPair.get(jointKey(a, b)) ?? []), f])
  }

  const counted = new Set<string>()
  const hardware = (list: ManualFixing[]) => {
    const own = list.filter(f => !counted.has(f.uid))
    own.forEach(f => counted.add(f.uid))
    const lines = new Map<string, FastenerLine>()
    for (const line of own.flatMap(f => f.lines)) {
      const key = `${line.kind}|${line.spec}`
      lines.set(key, { ...line, quantity: line.quantity + (lines.get(key)?.quantity ?? 0) })
    }
    return { lines: [...lines.values()], markers: own.map(f => f.marker) }
  }

  const result = joints.map((j) => {
    const list = j.key ? byPair.get(j.key) : undefined
    if (!list || !j.auto)
      return j
    byPair.delete(j.key!)
    const { lines, markers } = hardware(list)
    const notes = [...new Set(list.flatMap(f => f.notes))]
    if (picked.has(j.key!))
      return { ...j, extras: [...j.extras, ...lines], markers: [...j.markers, ...markers], notes: [...j.notes, `Mais ${list.length} ${list.length === 1 ? 'fixação manual' : 'fixações manuais'}.`] }

    return { ...j, method: 'manual' as const, structural: true, overridden: false, fastener: lines[0] ?? null, extras: lines.slice(1), markers, level: worst(list.map(f => f.level)), notes }
  })

  // Parts a fastener holds together across a small gap have no joint of their own yet...
  for (const [key, list] of byPair) {
    const [a, b] = list[0]!.pairs.find(([x, y]) => jointKey(x, y) === key)!
    const { lines, markers } = hardware(list)
    result.push(joint({ id: `manual:${key}`, method: 'manual', a, b, structural: true, fastener: lines[0] ?? null, extras: lines.slice(1), markers, level: worst(list.map(f => f.level)), notes: [...new Set(list.flatMap(f => f.notes))] }))
  }

  return result
}
