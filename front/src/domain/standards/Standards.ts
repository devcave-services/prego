import type { HardwareFigures } from './HardwareCatalog'
import type { MaterialFamily, MaterialFamilySpec } from '@/types'
import { HardwareCatalog } from './HardwareCatalog'

export type FamilyGroup = 'wood' | 'metal' | 'glass' | 'other'

/** Usual physical properties of what a material is made of: catalogue figures, not certified data for a product. */
export interface FamilyProps {
  family: MaterialFamily
  label: string
  group: FamilyGroup
  /** kg/m³ */
  density: number
  /** Modulus of elasticity, MPa (N/mm²). */
  elasticity: number
  /** Bending strength (wood, panels, glass) or yield strength (metals), MPa. */
  strength: number
  /** Long-term creep factor: MDF and MDP creep a lot, metals don't. */
  creep: number
  /** Screw holding relative to MDF (1 = MDF); 0 where wood screws don't apply. */
  screwHolding: number
}

export interface StandardsData {
  families: Array<Omit<MaterialFamilySpec, 'id' | 'created_at' | 'updated_at'>>
  hardware: HardwareFigures[]
}

const GROUPS: Record<MaterialFamily, FamilyGroup> = {
  mdf: 'wood',
  mdp: 'wood',
  plywood: 'wood',
  osb: 'wood',
  solid_wood: 'wood',
  steel: 'metal',
  stainless_steel: 'metal',
  aluminum: 'metal',
  glass: 'glass',
  other: 'other',
}

/**
 * What materials and hardware withstand, as the administrators keep it in the
 * API. The whole app works with one set of figures, loaded before any page.
 */
export class Standards {
  private static loaded: Standards | null = null

  readonly hardware: HardwareCatalog
  readonly families: FamilyProps[]

  constructor(data: StandardsData) {
    this.hardware = new HardwareCatalog(data.hardware)
    this.families = data.families.map(f => ({
      family: f.family,
      label: f.label,
      group: GROUPS[f.family],
      density: f.density_kg_m3,
      elasticity: f.elasticity_mpa,
      strength: f.strength_mpa,
      creep: f.creep,
      screwHolding: f.screw_holding,
    }))
  }

  static use(data: StandardsData): Standards {
    Standards.loaded = new Standards(data)

    return Standards.loaded
  }

  static get current(): Standards {
    if (!Standards.loaded)
      throw new Error('The standards have to be loaded before anything is analysed.')

    return Standards.loaded
  }

  family(family: MaterialFamily): FamilyProps {
    return this.families.find(f => f.family === family)!
  }
}
