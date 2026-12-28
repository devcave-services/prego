import type { Furniture, FurnitureInput } from '@/types'
import { DEFAULT_FASTENING } from '@/domain/furniture'
import { boundingBox, makePart } from '@/lib/parts'
import { furnitureExample } from './catalog'
import { MDF_FREIJO_18 } from './materials'

const timestamp = '2026-12-10T15:30:00.000Z'

// Deliberately wider than a 2750 mm sheet, to show the oversize alert...
const tvPanelParts = [
  makePart({ name: 'Painel', material_id: MDF_FREIJO_18, width_mm: 3000, height_mm: 1100, depth_mm: 18, x_mm: 0, y_mm: 0, z_mm: 0 }),
  makePart({ name: 'Prateleira inferior', role: 'shelf', material_id: MDF_FREIJO_18, width_mm: 1600, height_mm: 18, depth_mm: 350, x_mm: 700, y_mm: 250, z_mm: 18 }),
  makePart({ name: 'Prateleira superior', role: 'shelf', material_id: MDF_FREIJO_18, width_mm: 1600, height_mm: 18, depth_mm: 200, x_mm: 700, y_mm: 800, z_mm: 18 }),
]

const seed: FurnitureInput[] = [
  {
    name: 'Painel de TV',
    category: 'other',
    description: 'Painel ripado para sala com duas prateleiras.',
    mounting: 'wall',
    load_profile: 'light',
    ...boundingBox(tvPanelParts),
    parts: tvPanelParts,
    mechanisms: [],
    accessories: [{ material_id: 13, quantity: 12 }],
    fastening: { ...DEFAULT_FASTENING },
    joint_overrides: [],
    decorations: [],
  },
  furnitureExample('Estante 3 prateleiras'),
  furnitureExample('Armário 2 portas'),
  furnitureExample('Nicho decorativo'),
  furnitureExample('Criado-mudo 2 gavetas'),
  furnitureExample('Mesa industrial'),
]

export const furnitureSeed: Furniture[] = seed.map((furniture, i) => ({
  id: i + 1,
  tenant_id: 1,
  ...furniture,
  created_at: timestamp,
  updated_at: timestamp,
}))
