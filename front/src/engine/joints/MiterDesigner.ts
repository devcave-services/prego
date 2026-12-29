import type { Context } from '../context'
import type { Contact } from '../geometry'
import type { Axis, FastenerLine, FastenerMarker, Joint, Vec3 } from '../types'
import type { JoinMethod, JointOverride } from '@/types'
import { jointKey } from '@/domain/furniture'
import { edgeAxis } from '../doors'
import { fmt } from '../context'
import { AXES, extent, ownBox, spread, spreadCount, thickness } from '../geometry'
import { isTilted, ownDirection } from '../rotation'
import { along, boundsOf, cross, dot, PartSolid } from '../solid'
import { boltLine, bracketLine, dowelLine, nutLine, screwLine, weldLine } from './hardwareLines'
import { joint } from './JointSite'

type MiterMethod = Extract<JoinMethod, 'screws' | 'dowels' | 'brackets' | 'weld' | 'glue' | 'none'>
type Design = Pick<Joint, 'method' | 'structural'> & Partial<Joint>

/** Longest way through a part a screw is still driven (mm). */
const MAX_THROUGH_MM = 60

/**
 * Corners where both parts are cut at an angle, and whatever a tilted part
 * touches. Nothing lines up with the axes there: welds run around the face they
 * share, screws go in through the outer edge of one part along the other (or
 * square to the face, through a tilted part or what it leans on), and dowels
 * cross the face square to it.
 */
export class MiterDesigner {
  private readonly ctx: Context
  private readonly contact: Contact
  private readonly miter: NonNullable<Contact['miter']>
  private readonly solids: [PartSolid, PartSolid]
  private readonly override: JointOverride | null
  /** One of them is tilted, rather than both cut to close a corner. */
  private readonly leaning: boolean

  constructor(ctx: Context, contact: Contact & { miter: NonNullable<Contact['miter']> }, override: JointOverride | null) {
    this.ctx = ctx
    this.contact = contact
    this.miter = contact.miter
    this.solids = [new PartSolid(contact.a), new PartSolid(contact.b)]
    this.override = override
    this.leaning = isTilted(contact.a) || isTilted(contact.b)
  }

  design(): Joint {
    const options = this.options()
    const auto = this.automatic(options)
    const picked = this.override?.method as MiterMethod | null | undefined
    const applies = picked != null && options.includes(picked)
    const design = this.build(applies ? picked : auto)
    const key = jointKey(this.contact.a.uid, this.contact.b.uid)

    return joint({
      id: key,
      key,
      a: this.contact.a.uid,
      b: this.contact.b.uid,
      contact: { axis: this.contact.axis, patch: this.contact.patch, miter: true },
      auto: auto === 'none' ? 'contact' : auto,
      options,
      overridden: Boolean(this.override && (applies || this.override.count !== null || this.override.diameter_mm !== null || this.override.length_mm !== null)),
      ...design,
    })
  }

  private get specs() {
    return [this.ctx.specs.get(this.contact.a.uid)!, this.ctx.specs.get(this.contact.b.uid)!] as const
  }

  private options(): MiterMethod[] {
    const [a, b] = this.specs
    if (a.isGlass || b.isGlass)
      return ['glue', 'none']
    if (a.isMetal && b.isMetal)
      return [...(a.family === b.family && a.family !== 'aluminum' ? ['weld' as const] : []), 'brackets', 'glue', 'none']
    if (a.isMetal || b.isMetal)
      return ['brackets', 'glue', 'none']

    return ['screws', 'dowels', 'brackets', 'glue', 'none']
  }

  private automatic(options: MiterMethod[]): MiterMethod {
    const { metal_method, wood_method } = this.ctx.fastening
    if (options.includes('weld') && metal_method === 'weld')
      return 'weld'
    if (options.includes('screws'))
      return wood_method === 'dowels' ? 'dowels' : 'screws'

    return options.includes('brackets') ? 'brackets' : 'glue'
  }

  private build(method: MiterMethod): Design {
    switch (method) {
      case 'weld': return this.weld()
      case 'screws': return this.screws()
      case 'dowels': return this.dowels()
      case 'brackets': return this.brackets()
      case 'glue': return {
        method: 'glue',
        structural: true,
        level: 'warning',
        notes: [`${this.leaning ? 'Uma junta inclinada' : 'Meia-esquadria'} só com cola abre com o tempo: reforce com cavilhas, parafusos ou cantoneiras.`],
      }
      case 'none': return { method: 'contact', structural: false, notes: [`Sem fixação: as ${this.leaning ? 'peças' : 'pontas'} só encostam.`] }
    }
  }

  private weld(): Design {
    const { corners } = this.miter
    const markers = corners.map((head, i): FastenerMarker => ({ kind: 'weld', radius: 1.5, head, tip: corners[(i + 1) % corners.length]! }))
    const total = markers.reduce((sum, m) => sum + Math.hypot(...along(m.tip, m.head, -1)), 0)

    return {
      method: 'weld',
      structural: true,
      fastener: weldLine(markers.length),
      markers,
      notes: [
        `Solda em volta do ${this.leaning ? 'encontro' : 'corte em ângulo'}, ~${fmt(total / 10)} cm. Ponteie, confira o ${this.leaning ? 'ângulo' : 'esquadro'} e só então solde.`,
        'Esmerilhe a face aparente e pinte (fundo anticorrosivo).',
      ],
    }
  }

  private screws(): Design {
    const { screw_spacing_mm, edge_distance_mm } = this.ctx.fastening
    const drive = this.drive()
    if (!drive)
      return this.dowels()

    const { from, into, direction, through, depth } = drive
    const auto = this.ctx.picker.screw(through, depth, thickness(ownBox(into)))
    const diameter = this.override?.diameter_mm ?? auto.diameter
    const length = this.override?.length_mm ?? auto.length
    const markers = this.centres(screw_spacing_mm, edge_distance_mm).map((centre): FastenerMarker => {
      const head = along(centre, direction, -through)
      return { kind: 'screw', radius: diameter / 2, head, tip: along(head, direction, length) }
    })
    const outside = length > through + depth

    return {
      a: from.uid,
      b: into.uid,
      method: 'screws',
      structural: true,
      level: outside || (auto.short && !this.override?.length_mm) ? 'warning' : 'ok',
      fastener: screwLine(diameter, length, markers.length),
      markers,
      notes: [
        this.leaning
          ? `Cole e parafuse por "${from.name}" para dentro de "${into.name}", com furo-guia Ø ${fmt(Math.round(diameter * 0.7 * 2) / 2, 1)} mm.`
          : `Cole o corte e parafuse pela lateral de fora de "${from.name}" para dentro de "${into.name}", com furo-guia Ø ${fmt(Math.round(diameter * 0.7 * 2) / 2, 1)} mm.`,
        `Prenda com sargento${this.leaning ? '' : ' de canto'}: em ângulo, as peças escorregam ao apertar.`,
        ...(outside ? [`O parafuso de ${fmt(length)} mm atravessa "${into.name}".`] : auto.short ? [`Só cabe parafuso de ${fmt(length)} mm.`] : []),
      ],
    }
  }

  private dowels(): Design {
    const { normal } = this.miter
    const centres = this.centres(150, this.ctx.fastening.edge_distance_mm)
    const [middle] = centres
    const back = middle ? this.solids[0].crossing(middle, along([0, 0, 0], normal, -1)) : null
    const ahead = middle ? this.solids[1].crossing(middle, normal) : null
    const room = Math.max(0, Math.min(back?.[1] ?? 0, ahead?.[1] ?? 0) - 3)
    const thinnest = Math.min(...[this.contact.a, this.contact.b].map(p => thickness(ownBox(p))))
    const diameter = this.override?.diameter_mm ?? (thinnest >= 15 ? 8 : 6)
    const length = this.override?.length_mm ?? Math.max(10, Math.min(30, Math.floor((room * 2) / 5) * 5))
    const tight = room * 2 < length || length < 20

    return {
      method: 'dowels',
      structural: true,
      level: tight ? 'warning' : 'ok',
      fastener: dowelLine(diameter, length, centres.length),
      markers: centres.map(c => ({ kind: 'dowel', radius: diameter / 2, head: along(c, normal, -length / 2), tip: along(c, normal, length / 2) })),
      notes: [
        `Cavilhas com cola, furadas no esquadro com a face ${this.leaning ? 'em que as peças encostam' : 'do corte'}.`,
        ...(tight ? [`Cabem só ~${fmt(room * 2)} mm de cavilha ${this.leaning ? 'ali' : 'no corte'}: prefira parafusos ou cantoneiras por dentro.`] : []),
      ],
    }
  }

  private brackets(): Design {
    const metal = this.specs.filter(s => s.isMetal).length
    const centres = this.centres(400, 50)
    const n = centres.length
    const extras: FastenerLine[] = metal === 2
      ? [boltLine(6, 20, n * 2), nutLine(6, n * 2)]
      : metal
        ? [boltLine(6, 20, n), nutLine(6, n), screwLine(4, 20, n)]
        : [screwLine(3.5, 16, n * 2)]

    return {
      method: 'brackets',
      structural: true,
      fastener: metal ? bracketLine(40, n, true) : bracketLine(20, n),
      extras,
      markers: centres.map(c => ({ kind: 'bracket', radius: 3, head: along(c, this.miter.normal, -10), tip: along(c, this.miter.normal, 10) })),
      notes: [this.leaning ? 'Cantoneira dobrada no ângulo do encontro, presa nas duas peças.' : 'Cantoneira por dentro do canto, presa nas duas peças.'],
    }
  }

  /** The way a screw goes in: through the outer face of one part, along the length of the other; square to the face they share when one is tilted. */
  private drive() {
    const [middle] = this.centres(Infinity, 0)
    const { a, b } = this.contact
    const ways = ([[a, b, 0], [b, a, 1]] as const).flatMap(([from, into, i]) => {
      // The receiving part's cut end tells which way it runs away from the corner...
      const end = this.cutEnd(i === 0 ? 1 : 0)
      const directions = [
        ...(end ? [ownDirection(into, end.axis, -end.side as 1 | -1)] : []),
        ...(this.leaning ? [along([0, 0, 0], this.miter.normal, i === 0 ? 1 : -1)] : []),
      ]
      if (!middle)
        return []

      return directions.flatMap((direction) => {
        const through = -(this.solids[i].crossing(middle, direction)?.[0] ?? 0)
        const depth = this.solids[i === 0 ? 1 : 0].crossing(middle, direction)?.[1] ?? 0
        const fits = through > 1 && depth > 5 && (!this.leaning || through <= MAX_THROUGH_MM)
        return fits ? [{ from, into, direction, through, depth }] : []
      })
    })

    return ways.sort((x, y) => x.through - y.through)[0] ?? null
  }

  /** The end of part `i` whose cut makes this joint: the one its slanted face comes from. */
  private cutEnd(i: 0 | 1) {
    const part = i === 0 ? this.contact.a : this.contact.b
    const outward = along([0, 0, 0], this.miter.normal, i === 0 ? 1 : -1)
    const looks = (axis: Axis, side: 1 | -1) => dot(outward, ownDirection(part, axis, side))
    const ends = part.cuts.map(c => ({ ...edgeAxis(c.end), long: edgeAxis(c.long_side) }))

    return ends.find(e => looks(e.axis, e.side) > 1e-3 && looks(e.long.axis, e.long.side) < -1e-3) ?? null
  }

  /**
   * Middle of the shared face, repeated along the level axis of the corner (the one the cut doesn't lean on), or along
   * its longest side where a part is tilted.
   */
  private centres(spacing: number, edge: number): Vec3[] {
    const { corners, normal } = this.miter
    if (this.leaning)
      return this.centresAlongside(spacing, edge)

    const box = boundsOf(corners)
    const middle = AXES.map(a => (box.min[a] + box.max[a]) / 2) as Vec3
    const level = AXES.reduce((best, a) => (Math.abs(normal[a]) < Math.abs(normal[best]) ? a : best), AXES[0]!)
    const count = this.override?.count ?? null
    const positions = !Number.isFinite(spacing)
      ? [middle[level]]
      : count !== null
        ? spreadCount(box.min[level], box.max[level], count, edge)
        : extent(box, level) < 60 ? [middle[level]] : spread(box.min[level], box.max[level], spacing, edge)

    return positions.map((p) => {
      const at: Vec3 = [...middle]
      at[level] = p
      // The bounds' middle may sit a hair off the plane of an irregular face...
      return along(at, normal, dot(normal, along(corners[0]!, at, -1)))
    })
  }
  private centresAlongside(spacing: number, edge: number): Vec3[] {
    const { corners, normal } = this.miter
    const sides = corners.map((from, i) => along(corners[(i + 1) % corners.length]!, from, -1))
    const longest = sides.reduce((best, side) => (Math.hypot(...side) > Math.hypot(...best) ? side : best))
    const lengthwise = along([0, 0, 0], longest, 1 / Math.hypot(...longest))
    const crosswise = cross(normal, lengthwise)
    const [origin] = corners as [Vec3]
    const range = (direction: Vec3) => {
      const at = corners.map(p => dot(along(p, origin, -1), direction))
      return [Math.min(...at), Math.max(...at)] as const
    }
    const [from, to] = range(lengthwise)
    const [left, right] = range(crosswise)
    const count = this.override?.count ?? null
    const positions = !Number.isFinite(spacing) || (count === null && to - from < 60)
      ? [(from + to) / 2]
      : count !== null ? spreadCount(from, to, count, edge) : spread(from, to, spacing, edge)

    return positions.map(p => along(along(origin, lengthwise, p), crosswise, (left + right) / 2))
  }
}
