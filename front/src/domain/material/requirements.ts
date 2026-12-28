import type { Material, MaterialKind } from '@/types'

export type RequiredField = 'family' | 'hardware_kind' | 'section' | 'length_mm' | 'width_mm' | 'thickness_mm'

const CUT: RequiredField[] = ['family', 'length_mm', 'width_mm', 'thickness_mm']

/** What the estimates and the analysis can't do without, for each kind of material. */
const REQUIRED: Record<MaterialKind, RequiredField[]> = {
  sheet: CUT,
  lumber: CUT,
  tube: ['section', ...CUT],
  profile: ['section', ...CUT],
  hardware: ['hardware_kind'],
  finish: [],
  other: [],
}

export function missingFields(material: Pick<Material, 'kind' | RequiredField>): RequiredField[] {
  return REQUIRED[material.kind].filter(field => material[field] == null)
}
