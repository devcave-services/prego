import type { FasteningSettings, FurnitureInput } from '@/types'
import { NO_ROTATION } from '@/engine/rotation'
import { settled } from './geometry'

export const DEFAULT_FASTENING: FasteningSettings = {
  wood_method: 'screws',
  metal_method: 'weld',
  screw_spacing_mm: 150,
  edge_distance_mm: 40,
  nail_spacing_mm: 100,
}

/** An empty furniture, for "Novo móvel". */
export function blankFurniture(): FurnitureInput {
  return {
    name: 'Novo móvel',
    category: 'other',
    description: null,
    width_mm: 0,
    height_mm: 0,
    depth_mm: 0,
    mounting: 'floor',
    load_profile: 'medium',
    parts: [],
    mechanisms: [],
    accessories: [],
    fastening: { ...DEFAULT_FASTENING },
    joint_overrides: [],
    decorations: [],
  }
}

/**
 * Fills the fields older records (and generated drafts) may lack, so editors and
 * the engine can rely on them. Parts turned by a right angle get their sizes swapped instead.
 */
export function normalizeFurniture<T extends FurnitureInput>(furniture: T): T {
  return {
    ...furniture,
    mounting: furniture.mounting ?? 'floor',
    load_profile: furniture.load_profile ?? 'medium',
    parts: furniture.parts.map(p => settled({ ...p, role: p.role ?? 'structure', rotation: p.rotation ?? NO_ROTATION, banded_edges: p.banded_edges ?? [], cuts: p.cuts ?? [], fasteners: p.fasteners ?? [], module: p.module ?? null })),
    mechanisms: (furniture.mechanisms ?? []).map(m => ({ ...m, clearance_mm: m.clearance_mm ?? null })),
    accessories: furniture.accessories ?? [],
    fastening: { ...DEFAULT_FASTENING, ...furniture.fastening },
    joint_overrides: furniture.joint_overrides ?? [],
    decorations: furniture.decorations ?? [],
  }
}

/** Only the fields the API accepts, in a stable order (for dirty checks and saving). */
export function toFurnitureInput(furniture: FurnitureInput): FurnitureInput {
  const f = normalizeFurniture(furniture)

  return {
    name: f.name,
    category: f.category,
    description: f.description,
    width_mm: f.width_mm,
    height_mm: f.height_mm,
    depth_mm: f.depth_mm,
    mounting: f.mounting,
    load_profile: f.load_profile,
    parts: f.parts,
    mechanisms: f.mechanisms,
    accessories: f.accessories,
    fastening: f.fastening,
    joint_overrides: f.joint_overrides,
    decorations: f.decorations,
  }
}

/** The key of the joint between two parts, as stored in `joint_overrides`. */
export function jointKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`
}
