import type { JointOptions, JointStrategy } from './strategies'
import type { Context } from '../context'
import type { Contact } from '../geometry'
import type { Joint, Level } from '../types'
import type { JoinMethod, JointOverride } from '@/types'
import { roleOf } from '../context'
import { extent, thicknessAxis } from '../geometry'
import { joint, JointSite } from './JointSite'
import { MiterDesigner } from './MiterDesigner'
import { BEARING, MIN_SCREW_EDGE_MM, PINS, STRATEGIES } from './strategies'

const PICKABLE = Object.keys(STRATEGIES) as JoinMethod[]

/**
 * Decides how every pair of touching parts is joined: doors and drawers only
 * touch the carcass (their hardware comes from the mechanism), adjustable shelves
 * sit on pins, and everything else gets the automatic method for its materials
 * and geometry, unless the user picked another one (and its count or size).
 */
export class JointDesigner {
  private readonly ctx: Context
  private readonly overrides: Map<string, JointOverride>

  constructor(ctx: Context) {
    this.ctx = ctx
    this.overrides = new Map(ctx.overrides.map(o => [o.key, o]))
  }

  design(contact: Contact): Joint {
    const site = new JointSite(contact, this.ctx)
    const moving = this.movingContact(site)
    if (moving)
      return moving

    const override = this.overrides.get(site.key) ?? null
    if (contact.miter)
      return new MiterDesigner(this.ctx, { ...contact, miter: contact.miter }, override).design()

    const auto = this.automatic(site)
    const picked = override?.method ? STRATEGIES[override.method] : null
    const strategy = picked?.applies(site) ? picked : auto.strategy
    const options: JointOptions = { fastening: this.ctx.fastening, override }
    const designed = strategy.design(site, options)

    if (strategy === auto.strategy && auto.note) {
      designed.notes.push(auto.note)
      designed.level = worst(designed.level, 'warning')
    }

    return {
      ...designed,
      auto: auto.strategy.method,
      options: PICKABLE.filter(m => STRATEGIES[m].applies(site)),
      overridden: Boolean(override && (picked?.applies(site) || override.count !== null || override.diameter_mm !== null || override.length_mm !== null)),
    }
  }

  /** Doors and drawers closing against the carcass: no fasteners here, the mechanism has them. */
  private movingContact(site: JointSite): Joint | null {
    const contactOnly = (notes: string[], level: Level = 'ok') => joint({ ...site.base, method: 'contact', structural: false, notes, level })
    const together = this.ctx.movingOf.get(site.a.uid)
    if (together && together === this.ctx.movingOf.get(site.b.uid))
      return null

    const roles = [roleOf(this.ctx, site.a), roleOf(this.ctx, site.b)]

    if (roles.filter(r => r === 'door').length === 2)
      return contactOnly(['Portas encostadas uma na outra: deixe 2 a 3 mm de folga para abrirem.'], 'warning')
    if (roles.includes('door'))
      return contactOnly(['A porta encosta aqui quando fechada; as dobradiças estão na lista da porta.'])
    if (roles.filter(r => r === 'drawer').length === 1) {
      return site.axis === 2
        ? contactOnly(['A frente da gaveta encosta aqui quando fechada.'])
        : contactOnly(['A gaveta raspa nesta peça: deixe folga para ela correr.'], 'warning')
    }
    if (roles.filter(r => r === 'adjustable_shelf').length === 1 && [site.a, site.b].some(p => p.role === 'back'))
      return contactOnly(['A prateleira regulável só encosta no fundo.'])

    return null
  }

  /** The method a joiner would use for these materials and this geometry, with a caveat when there is one. */
  private automatic(site: JointSite): { strategy: JointStrategy, note?: string } {
    const { fastening } = this.ctx

    if (PINS.applies(site))
      return { strategy: PINS }
    if ((site.a.role === 'adjustable_shelf') !== (site.b.role === 'adjustable_shelf') && site.axis === 1)
      return { strategy: BEARING }

    if (site.bothMetal) {
      if (fastening.metal_method === 'weld' && STRATEGIES.weld.applies(site))
        return { strategy: STRATEGIES.weld }
      // A bolt crosses two walls side by side; a tube butting into another needs a bolted bracket...
      if (STRATEGIES.bolts.applies(site) && !site.barEnd)
        return { strategy: STRATEGIES.bolts }
      if (STRATEGIES.brackets.applies(site))
        return { strategy: STRATEGIES.brackets }
      return { strategy: STRATEGIES.glue }
    }

    if (site.hasGlass) {
      const glassOnTop = site.axis === 1 && (site.contact.side === 1 ? site.specB : site.specA).isGlass
      return { strategy: glassOnTop ? BEARING : STRATEGIES.glue }
    }

    // A tube's open end takes no screw: what rests on it just bears, anything else needs a bracket...
    if (site.hasMetal && site.barEnd)
      return { strategy: BEARING.applies(site) ? BEARING : STRATEGIES.brackets }
    if (site.hasMetal)
      return { strategy: STRATEGIES.screws.applies(site) ? STRATEGIES.screws : STRATEGIES.bolts }

    return this.wooden(site)
  }

  private wooden(site: JointSite): { strategy: JointStrategy, note?: string } {
    const { fastening } = this.ctx
    const thinFace = (site.thin(site.A, site.specA) && site.faceA) || (site.thin(site.B, site.specB) && site.faceB)

    if (thinFace && STRATEGIES.nails.applies(site))
      return { strategy: STRATEGIES.nails }
    if (STRATEGIES.groove.applies(site))
      return { strategy: STRATEGIES.groove }

    const d = site.direction()
    if (!d)
      return { strategy: STRATEGIES.dowels }
    if (site.faceA && site.faceB)
      return { strategy: STRATEGIES.screws }

    const edge = extent(d.intoBox, thicknessAxis(d.intoBox))
    if (edge < MIN_SCREW_EDGE_MM) {
      return {
        strategy: STRATEGIES.brackets,
        note: `A borda de "${d.into.name}" tem ${edge.toLocaleString('pt-BR')} mm: fina demais para parafuso. Use cantoneiras (ou cola + cavilha).`,
      }
    }

    if (fastening.wood_method === 'minifix' && STRATEGIES.minifix.applies(site))
      return { strategy: STRATEGIES.minifix }
    if (fastening.wood_method === 'dowels')
      return { strategy: STRATEGIES.dowels }

    return { strategy: STRATEGIES.screws }
  }
}

function worst(a: Level, b: Level): Level {
  const order: Level[] = ['ok', 'info', 'warning', 'error']

  return order.indexOf(a) >= order.indexOf(b) ? a : b
}
