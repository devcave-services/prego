import type { Direction, JointSite } from './JointSite'
import type { FastenerMarker, Joint, JointMethod, Level } from '../types'
import type { FasteningSettings, JoinMethod, JointOverride } from '@/types'
import { formatNumber } from '@/lib/format'
import { extent, planeAxes, spread, thicknessAxis } from '../geometry'
import { boltLine, bracketFixings, bracketLine, dowelDiameter, dowelLine, minifixLine, nailLine, nutLine, pilotHole, pinLine, screwLine, selfDrillingLine, weldLine } from './hardwareLines'
import { at, canWeld, joint } from './JointSite'

/** Thinnest edge that still holds a 3.5 mm screw without splitting. */
export const MIN_SCREW_EDGE_MM = 12
/** Minifix housings need at least this much panel. */
const MIN_MINIFIX_PANEL_MM = 15
const MINIFIX_SPACING_MM = 250
const DOWEL_SPACING_MM = 150
/** Wood left between the end of a dowel and the other face. */
const DOWEL_COVER_MM = 3
const BRACKET_SPACING_MM = 400
const STITCH_WELD_MM = 30

export interface JointOptions {
  fastening: FasteningSettings
  /** The user's choices for this joint (count, sizes); the method was already resolved. */
  override: JointOverride | null
}

/**
 * One way of joining two touching parts. `applies` says whether the method makes
 * sense for that pair (it's offered in the joint editor), and `design` works out
 * the fasteners, how many, where they go and what to watch out for.
 */
export abstract class JointStrategy {
  abstract readonly method: JointMethod

  abstract applies(site: JointSite): boolean

  abstract design(site: JointSite, options: JointOptions): Joint

  protected count(options: JointOptions): number | null {
    return options.override?.count ?? null
  }
}

export class ScrewsStrategy extends JointStrategy {
  readonly method = 'screws'

  applies(site: JointSite): boolean {
    if (site.hasGlass)
      return false

    const d = site.direction()
    // Wood screws need wood (or a thin metal wall) to bite into, and a side of a tube to go through, not its open end...
    return d !== null
      && (!d.intoSpec.isMetal || site.wall(d.intoBox, d.intoSpec) <= 3)
      && !(site.barEnd && site.hasMetal && !site.bothMetal)
  }

  design(site: JointSite, options: JointOptions): Joint {
    const d = site.direction()!
    const { fastening, override } = options
    const through = site.wall(d.throughBox, d.throughSpec)
    const into = extent(d.intoBox, site.axis)
    const edge = d.intoSpec.isBar ? Infinity : extent(d.intoBox, thicknessAxis(d.intoBox))
    const { picker } = site.ctx
    const auto = d.throughSpec.isMetal && !d.intoSpec.isMetal
      ? picker.metalToWoodScrew(through, into)
      : d.intoSpec.isMetal
        ? { ...picker.selfDrillingScrew(through + 10), short: false }
        : picker.screw(through, into, edge)
    const diameter = override?.diameter_mm ?? auto.diameter
    const length = override?.length_mm ?? auto.length
    const positions = site.positions(fastening.screw_spacing_mm, fastening.edge_distance_mm, 2, this.count(options))
    const head = site.plane - d.dir * through
    const notes: string[] = []
    let level: Level = 'ok'

    if (d.throughSpec.isMetal && !d.intoSpec.isMetal)
      notes.push(`Furar "${d.through.name}" com broca de ${formatNumber(diameter + 0.5, 1)} mm e parafusar em "${d.into.name}".`)
    else if (d.intoSpec.isMetal)
      notes.push(`Parafuso autobrocante através de "${d.through.name}" na chapa de "${d.into.name}".`)
    else
      notes.push(`Parafusar através de "${d.through.name}" até ${site.faceOf(d.intoBox, d.intoSpec) ? 'a face' : 'a borda'} de "${d.into.name}".`, `Furo-guia ${pilotHole(diameter)} com escareador; mantenha ${formatNumber(fastening.edge_distance_mm)} mm das pontas.`)

    if (!d.intoSpec.isMetal && edge < MIN_SCREW_EDGE_MM) {
      level = 'warning'
      notes.push(`A borda de "${d.into.name}" tem ${formatNumber(edge)} mm: fina demais para parafuso. Prefira cantoneiras.`)
    }
    else if (length > through + into) {
      level = 'warning'
      notes.push(`O parafuso de ${formatNumber(length)} mm atravessa "${d.into.name}" (${formatNumber(into)} mm).`)
    }
    else if (auto.short && !override?.length_mm) {
      level = 'warning'
      notes.push(`Só cabe parafuso de ${formatNumber(length)} mm: ${formatNumber(length - through)} mm de rosca na peça receptora.`)
    }

    if (!d.throughSpec.isMetal && site.isExterior(head))
      notes.push('A cabeça fica aparente: use tapa-furo, ou fixe por dentro com cavilha/minifix.')

    // Two panels laid face to face are screwed in a grid, not a single row...
    const patch = site.contact.patch
    const rows = site.faceA && site.faceB && site.bothWood && extent(patch, site.short) > 150
      ? spread(patch.min[site.short], patch.max[site.short], 200, 40, 2)
      : [(patch.min[site.short] + patch.max[site.short]) / 2]
    const markers = rows.flatMap(r => positions.map(p => ({
      kind: 'screw' as const,
      radius: diameter / 2,
      head: at({ [site.axis]: head, [site.long]: p, [site.short]: r }),
      tip: at({ [site.axis]: head + d.dir * length, [site.long]: p, [site.short]: r }),
    })))

    return joint({
      ...site.base,
      a: d.through.uid,
      b: d.into.uid,
      method: 'screws',
      structural: true,
      level,
      fastener: (d.intoSpec.isMetal ? selfDrillingLine : screwLine)(diameter, length, markers.length),
      markers,
      notes,
    })
  }
}

export class MinifixStrategy extends JointStrategy {
  readonly method = 'minifix'

  applies(site: JointSite): boolean {
    const d = site.direction()

    return site.bothWood
      && d !== null
      && site.faceOf(d.throughBox, d.throughSpec)
      && !site.faceOf(d.intoBox, d.intoSpec)
      && extent(d.throughBox, site.axis) >= MIN_MINIFIX_PANEL_MM
      && extent(d.intoBox, thicknessAxis(d.intoBox)) >= MIN_MINIFIX_PANEL_MM
  }

  design(site: JointSite, options: JointOptions): Joint {
    const d = site.direction()!
    const positions = site.positions(MINIFIX_SPACING_MM, Math.max(37, options.fastening.edge_distance_mm), 2, this.count(options))
    const through = extent(d.throughBox, site.axis)
    const head = site.plane - d.dir * (through / 2)

    return joint({
      ...site.base,
      a: d.through.uid,
      b: d.into.uid,
      method: 'minifix',
      structural: true,
      fastener: minifixLine(positions.length),
      extras: [dowelLine(8, 30, positions.length)],
      markers: site.line(positions, head, site.plane + d.dir * 34, 'minifix', 3),
      notes: [
        `Tambor de 15 mm em "${d.through.name}" e pino na borda de "${d.into.name}", com uma cavilha ao lado de cada um.`,
        'Desmontável e sem cabeça aparente; ideal para móveis que vão mudar de lugar.',
      ],
    })
  }
}

export class DowelsStrategy extends JointStrategy {
  readonly method = 'dowels'

  applies(site: JointSite): boolean {
    return site.bothWood && !site.thin(site.A, site.specA) && !site.thin(site.B, site.specB)
  }

  design(site: JointSite, options: JointOptions): Joint {
    const thinnest = Math.min(extent(site.A, thicknessAxis(site.A)), extent(site.B, thicknessAxis(site.B)))
    const diameter = options.override?.diameter_mm ?? dowelDiameter(thinnest)
    // The hole stops short of the outer face: in a 15 mm side most of the dowel goes into the shelf...
    const roomA = extent(site.A, site.axis) - DOWEL_COVER_MM
    const roomB = extent(site.B, site.axis) - DOWEL_COVER_MM
    const length = options.override?.length_mm ?? Math.max(10, Math.min(30, Math.floor((roomA + roomB) / 5) * 5))
    const inA = Math.min(roomA, Math.max(length / 2, length - roomB))
    const { side } = site.contact
    const positions = site.positions(DOWEL_SPACING_MM, options.fastening.edge_distance_mm, 2, this.count(options))
    const butt = !site.faceA && !site.faceB
    const tight = length > roomA + roomB

    return joint({
      ...site.base,
      method: 'dowels',
      structural: true,
      level: butt || tight ? 'warning' : 'ok',
      fastener: dowelLine(diameter, length, positions.length),
      markers: site.line(positions, site.plane - side * inA, site.plane + side * (length - inA), 'dowel', diameter / 2),
      notes: [
        butt
          ? 'Emenda topo a topo: só cola + cavilhas. Se for estrutural, reforce por trás com travessa ou sarrafo.'
          : 'Cavilhas com cola, sem cabeça aparente. Use um gabarito de furação para alinhar os furos.',
        ...(tight ? [`Cabem só ~${formatNumber(roomA + roomB)} mm de cavilha: a de ${formatNumber(length)} mm sai do outro lado.`] : []),
      ],
    })
  }
}

export class NailsStrategy extends JointStrategy {
  readonly method = 'nails'

  applies(site: JointSite): boolean {
    const d = this.direction(site)

    return d !== null && extent(d.throughBox, site.axis) <= 25
  }

  design(site: JointSite, options: JointOptions): Joint {
    const d = this.direction(site)!
    const through = extent(d.throughBox, site.axis)
    const length = options.override?.length_mm ?? site.ctx.picker.nail(through + 12).length
    const spacing = options.fastening.nail_spacing_mm
    const positions = site.positions(spacing, 25, 2, this.count(options))
    const head = site.plane - d.dir * through

    return joint({
      ...site.base,
      a: d.through.uid,
      b: d.into.uid,
      method: 'nails',
      structural: true,
      fastener: nailLine(length, positions.length),
      markers: site.line(positions, head, head + d.dir * length, 'nail', 0.9),
      notes: [`Pregar ou grampear "${d.through.name}" a cada ${formatNumber(spacing)} mm, com cola.`],
    })
  }

  /** Through a wooden panel's face into wood. */
  private direction(site: JointSite): Direction | null {
    if (!site.bothWood)
      return null

    const thinFirst = [site.fromA, site.fromB].sort((x, y) => extent(x.throughBox, site.axis) - extent(y.throughBox, site.axis))

    return thinFirst.find(d => site.faceOf(d.throughBox, d.throughSpec)) ?? null
  }
}

export class GrooveStrategy extends JointStrategy {
  readonly method = 'groove'

  applies(site: JointSite): boolean {
    return this.pair(site) !== null
  }

  design(site: JointSite): Joint {
    const { thin, host } = this.pair(site)!
    const t = extent(thin.box, thicknessAxis(thin.box))

    return joint({
      ...site.base,
      method: 'groove',
      structural: true,
      notes: [`Encaixar "${thin.part.name}" num canal (rasgo) de ${formatNumber(t + 0.5, 1)} × 8 mm em "${host.name}", com cola.`],
    })
  }

  /** A thin panel whose edge meets the face of a thicker wooden panel. */
  private pair(site: JointSite) {
    if (!site.bothWood)
      return null
    if (site.thin(site.A, site.specA) && !site.faceA && site.faceB && !site.thin(site.B, site.specB))
      return { thin: { part: site.a, box: site.A }, host: site.b }
    if (site.thin(site.B, site.specB) && !site.faceB && site.faceA && !site.thin(site.A, site.specA))
      return { thin: { part: site.b, box: site.B }, host: site.a }

    return null
  }
}

export class BracketsStrategy extends JointStrategy {
  readonly method = 'brackets'

  applies(site: JointSite): boolean {
    return !site.hasGlass && site.direction() !== null && !(site.faceA && site.faceB)
  }

  design(site: JointSite, options: JointOptions): Joint {
    const d = site.direction()!
    const positions = site.positions(BRACKET_SPACING_MM, 50, 2, this.count(options))
    const n = positions.length
    // Steel brackets are bolted to metal and screwed to wood...
    const [bracket, how] = site.bothMetal
      ? [bracketLine(40, n, true), 'aparafusadas com porca']
      : site.hasMetal
        ? [bracketLine(30, n, true), 'com porca no metal e parafuso na madeira']
        : [bracketLine(20, n), 'parafusadas']

    return joint({
      ...site.base,
      a: d.through.uid,
      b: d.into.uid,
      method: 'brackets',
      structural: true,
      fastener: bracket,
      extras: bracketFixings([site.specA, site.specB].filter(s => s.isMetal).length, n),
      markers: site.line(positions, site.plane - d.dir * 10, site.plane + d.dir * 10, 'bracket', 3),
      notes: [`Cantoneiras por dentro, ${how} em "${d.through.name}" e em "${d.into.name}".`],
    })
  }
}

export class WeldStrategy extends JointStrategy {
  readonly method = 'weld'

  applies(site: JointSite): boolean {
    return canWeld(site.specA, site.specB)
  }

  design(site: JointSite, options: JointOptions): Joint {
    const patch = site.contact.patch
    const [u, v] = planeAxes(site.axis)
    const bar = site.specA.isBar || site.specB.isBar
    const markers: FastenerMarker[] = []
    let beads: number
    let totalMm: number

    if (bar && site.length <= 200 && this.count(options) === null) {
      // A tube meeting another is welded all around the contact...
      const corners = [[patch.min[u], patch.min[v]], [patch.max[u], patch.min[v]], [patch.max[u], patch.max[v]], [patch.min[u], patch.max[v]]] as const
      for (let i = 0; i < 4; i++) {
        const [p, q] = [corners[i]!, corners[(i + 1) % 4]!]
        markers.push({ kind: 'weld', radius: 1.5, head: at({ [site.axis]: site.plane, [u]: p[0], [v]: p[1] }), tip: at({ [site.axis]: site.plane, [u]: q[0], [v]: q[1] }) })
      }
      beads = 4
      totalMm = 2 * (extent(patch, u) + extent(patch, v))
    }
    else {
      // ...long seams get stitch welds (30 mm every ~150 mm) to limit warping.
      const positions = site.positions(options.fastening.screw_spacing_mm, Math.min(options.fastening.edge_distance_mm, 30), 2, this.count(options))
      const mid = (patch.min[site.short] + patch.max[site.short]) / 2
      for (const p of positions) {
        markers.push({
          kind: 'weld',
          radius: 1.5,
          head: at({ [site.axis]: site.plane, [site.long]: p - STITCH_WELD_MM / 2, [site.short]: mid }),
          tip: at({ [site.axis]: site.plane, [site.long]: p + STITCH_WELD_MM / 2, [site.short]: mid }),
        })
      }
      beads = positions.length
      totalMm = beads * STITCH_WELD_MM
    }

    return joint({
      ...site.base,
      method: 'weld',
      structural: true,
      fastener: weldLine(beads),
      markers,
      notes: [
        `${beads} ${beads === 1 ? 'cordão' : 'cordões'}, ~${formatNumber(totalMm / 10)} cm de solda. Ponteie, confira o esquadro e só então solde.`,
        'Lixe e pinte (fundo anticorrosivo) depois de soldar.',
      ],
    })
  }
}

export class BoltsStrategy extends JointStrategy {
  readonly method = 'bolts'

  applies(site: JointSite): boolean {
    return !site.hasGlass && extent(site.A, site.axis) + extent(site.B, site.axis) <= 160
  }

  design(site: JointSite, options: JointOptions): Joint {
    const grip = extent(site.A, site.axis) + extent(site.B, site.axis)
    const thinnest = Math.min(extent(site.A, site.axis), extent(site.B, site.axis))
    const auto = site.ctx.picker.bolt(grip, thinnest)
    const diameter = options.override?.diameter_mm ?? auto.diameter
    const length = options.override?.length_mm ?? auto.length
    const positions = site.positions(options.fastening.screw_spacing_mm * 2, Math.max(options.fastening.edge_distance_mm, diameter * 3), 2, this.count(options))
    const from = site.contact.side === 1 ? site.A.min[site.axis] : site.A.max[site.axis]
    const dir = site.contact.side
    const level: Level = length < grip + diameter ? 'warning' : 'ok'

    return joint({
      ...site.base,
      method: 'bolts',
      structural: true,
      level,
      fastener: boltLine(diameter, length, positions.length),
      extras: [nutLine(diameter, positions.length)],
      markers: site.line(positions, from, from + dir * length, 'bolt', diameter / 2),
      notes: [
        `Atravessa "${site.a.name}" e "${site.b.name}" (${formatNumber(grip)} mm) com furo de ${formatNumber(diameter + 1)} mm.`,
        ...(level === 'warning' ? [`M${formatNumber(diameter)} × ${formatNumber(length)} é curto para ${formatNumber(grip)} mm de aperto: falta rosca para a porca.`] : []),
      ],
    })
  }
}

export class GlueStrategy extends JointStrategy {
  readonly method = 'glue'

  applies(): boolean {
    return true
  }

  design(site: JointSite): Joint {
    const adhesive = site.hasGlass
      ? 'silicone estrutural ou cola UV'
      : site.hasMetal ? 'adesivo epóxi ou PU' : 'cola PVA (cola branca de marcenaria)'

    return joint({
      ...site.base,
      method: 'glue',
      structural: true,
      level: site.hasGlass ? 'ok' : 'warning',
      notes: [`Colar com ${adhesive}.`, ...(site.hasGlass ? [] : ['Só cola não aguenta esforço de tração: use em peças que só se apoiam.'])],
    })
  }
}

/** A part resting on top of another: gravity holds it (glass shelves on supports, loose shelves). */
export class BearingStrategy extends JointStrategy {
  readonly method = 'bearing'

  applies(site: JointSite): boolean {
    return site.axis === 1
  }

  design(site: JointSite): Joint {
    const upper = site.contact.side === 1 ? site.b : site.a

    return joint({
      ...site.base,
      method: 'bearing',
      structural: true,
      notes: [`"${upper.name}" fica apoiada por cima, sem fixação.`],
    })
  }
}

export class NoneStrategy extends JointStrategy {
  readonly method = 'contact'

  applies(): boolean {
    return true
  }

  design(site: JointSite): Joint {
    return joint({
      ...site.base,
      method: 'contact',
      structural: false,
      notes: ['Sem fixação: as peças só encostam.'],
    })
  }
}

/** Adjustable shelves sit on pins in a row of holes (32 mm system). */
export class PinsStrategy extends JointStrategy {
  readonly method = 'pins'

  applies(site: JointSite): boolean {
    const shelf = this.shelfSide(site)
    if (!shelf)
      return false

    const [shelfBox, otherBox] = shelf === 'a' ? [site.A, site.B] : [site.B, site.A]

    return site.axis !== 1 && thicknessAxis(shelfBox) !== site.axis && thicknessAxis(otherBox) === site.axis
  }

  design(site: JointSite, options: JointOptions): Joint {
    const isA = this.shelfSide(site) === 'a'
    const shelf = isA ? site.a : site.b
    const shelfBox = isA ? site.A : site.B
    const along = planeAxes(site.axis).find(a => a !== 1)!
    const patch = site.contact.patch
    const length = extent(patch, along)
    const count = this.count(options)
    const positions = count !== null && count !== 2
      ? Array.from({ length: Math.max(count, 1) }, (_, i) => patch.min[along] + (length * (i + 1)) / (Math.max(count, 1) + 1))
      : length >= 120
        ? [patch.min[along] + 40, patch.max[along] - 40]
        : [patch.min[along] + length / 4, patch.max[along] - length / 4]
    const dir = isA ? site.contact.side : -site.contact.side
    const y = shelfBox.min[1] - 3

    return joint({
      ...site.base,
      a: shelf.uid,
      b: isA ? site.b.uid : site.a.uid,
      method: 'pins',
      structural: true,
      fastener: pinLine(positions.length),
      markers: positions.map(p => ({
        kind: 'pin' as const,
        radius: 2.5,
        head: at({ [site.axis]: site.plane - dir * 8, 1: y, [along]: p }),
        tip: at({ [site.axis]: site.plane + dir * 10, 1: y, [along]: p }),
      })),
      notes: ['Furação em fileira (sistema 32 mm) na lateral para regular a altura.'],
    })
  }

  private shelfSide(site: JointSite): 'a' | 'b' | null {
    const aShelf = site.a.role === 'adjustable_shelf'
    const bShelf = site.b.role === 'adjustable_shelf'
    if (aShelf === bShelf)
      return null

    return aShelf ? 'a' : 'b'
  }
}

/** The strategies a user can pick in the joint editor, keyed by the API's method names. */
export const STRATEGIES: Record<Exclude<JoinMethod, 'none'>, JointStrategy> & { none: JointStrategy } = {
  screws: new ScrewsStrategy(),
  minifix: new MinifixStrategy(),
  dowels: new DowelsStrategy(),
  nails: new NailsStrategy(),
  groove: new GrooveStrategy(),
  brackets: new BracketsStrategy(),
  weld: new WeldStrategy(),
  bolts: new BoltsStrategy(),
  glue: new GlueStrategy(),
  none: new NoneStrategy(),
}

export const PINS = new PinsStrategy()
export const BEARING = new BearingStrategy()
