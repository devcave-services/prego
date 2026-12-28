import type { Material, MaterialInput } from '@/types'

const timestamp = '2026-12-01T12:00:00.000Z'

type Required = 'name' | 'kind' | 'unit' | 'length_mm' | 'width_mm' | 'thickness_mm' | 'unit_price' | 'stock_quantity' | 'color' | 'notes'
type SeedMaterial = Pick<MaterialInput, Required> & Partial<MaterialInput>

const seed: SeedMaterial[] = [
  { name: 'MDF Branco TX 15 mm', kind: 'sheet', family: 'mdf', unit: 'sheet', length_mm: 2750, width_mm: 1830, thickness_mm: 15, unit_price: '289.90', stock_quantity: 8, color: '#f1f0ec', notes: 'Chapa padrão para caixaria.' },
  { name: 'MDF Freijó 18 mm', kind: 'sheet', family: 'mdf', unit: 'sheet', length_mm: 2750, width_mm: 1830, thickness_mm: 18, unit_price: '419.90', stock_quantity: 3, color: '#b98a5e', notes: null },
  { name: 'MDF Branco 6 mm (fundo)', kind: 'sheet', family: 'mdf', unit: 'sheet', length_mm: 2750, width_mm: 1830, thickness_mm: 6, unit_price: '129.90', stock_quantity: 4, color: '#e7e5df', notes: 'Fundos de móveis e gavetas.' },
  { name: 'Compensado Naval 15 mm', kind: 'sheet', family: 'plywood', unit: 'sheet', length_mm: 2200, width_mm: 1600, thickness_mm: 15, unit_price: '239.00', stock_quantity: 2, color: '#c9a46c', notes: null },
  { name: 'MDP Grafite 18 mm', kind: 'sheet', family: 'mdp', unit: 'sheet', length_mm: 2750, width_mm: 1840, thickness_mm: 18, unit_price: '349.90', stock_quantity: 2, color: '#4b5057', notes: null },
  { name: 'Tábua de Pinus 3000 × 300 × 25', kind: 'lumber', family: 'solid_wood', unit: 'piece', length_mm: 3000, width_mm: 300, thickness_mm: 25, unit_price: '59.90', stock_quantity: 10, color: '#e2c28f', notes: null },
  { name: 'Sarrafo de Pinus 3000 × 70 × 20', kind: 'lumber', family: 'solid_wood', unit: 'piece', length_mm: 3000, width_mm: 70, thickness_mm: 20, unit_price: '14.90', stock_quantity: 20, color: '#dcb47c', notes: null },
  { name: 'Caibro de Eucalipto 3000 × 70 × 50', kind: 'lumber', family: 'solid_wood', unit: 'piece', length_mm: 3000, width_mm: 70, thickness_mm: 50, unit_price: '32.50', stock_quantity: 6, color: '#a87a4f', notes: null },
  { name: 'Dobradiça caneco 35 mm', kind: 'hardware', hardware_kind: 'hinge', unit: 'unit', length_mm: null, width_mm: null, thickness_mm: null, unit_price: '6.90', stock_quantity: 12, color: '#9ca3af', notes: 'Com amortecedor.' },
  { name: 'Corrediça telescópica 450 mm (par)', kind: 'hardware', hardware_kind: 'slide', pack_quantity: 2, unit: 'unit', length_mm: 450, width_mm: null, thickness_mm: null, unit_price: '34.90', stock_quantity: 6, color: '#9ca3af', notes: null },
  { name: 'Puxador alumínio 128 mm', kind: 'hardware', hardware_kind: 'handle', unit: 'piece', length_mm: 128, width_mm: null, thickness_mm: null, unit_price: '12.50', stock_quantity: 20, color: '#6b7280', notes: null },
  { name: 'Parafuso 4,0 × 40 (cento)', kind: 'hardware', hardware_kind: 'screw', diameter_mm: 4, pack_quantity: 100, unit: 'unit', length_mm: 40, width_mm: null, thickness_mm: null, unit_price: '18.00', stock_quantity: 5, color: '#71717a', notes: null },
  { name: 'Fita de borda branca 22 mm', kind: 'finish', unit: 'meter', length_mm: null, width_mm: 22, thickness_mm: null, unit_price: '0.89', stock_quantity: 200, color: '#fafafa', notes: null },
  { name: 'Verniz PU acetinado 900 ml', kind: 'finish', unit: 'liter', length_mm: null, width_mm: null, thickness_mm: null, unit_price: '64.90', stock_quantity: 3, color: '#d4a373', notes: null },
  { name: 'Metalon 30 × 30 × 1,2 mm', kind: 'tube', family: 'steel', section: 'square', unit: 'piece', length_mm: 6000, width_mm: 30, section_height_mm: null, thickness_mm: 1.2, unit_price: '89.90', stock_quantity: 4, color: '#3f3f46', notes: null },
  { name: 'Metalon 20 × 40 × 1,2 mm', kind: 'tube', family: 'steel', section: 'rectangular', unit: 'meter', length_mm: 6000, width_mm: 20, section_height_mm: 40, thickness_mm: 1.2, unit_price: '16.50', stock_quantity: 3, color: '#27272a', notes: null },
  { name: 'Cantoneira 1" × 1/8"', kind: 'profile', family: 'steel', section: 'angle', unit: 'piece', length_mm: 6000, width_mm: 25.4, section_height_mm: null, thickness_mm: 3.17, unit_price: '62.00', stock_quantity: 2, color: '#52525b', notes: null },
  { name: 'Vidro temperado 8 mm', kind: 'sheet', family: 'glass', unit: 'square_meter', length_mm: 2400, width_mm: 1600, thickness_mm: 8, unit_price: '210.00', stock_quantity: 1, color: '#bfdbfe', notes: null },
]

export const materialsSeed: Material[] = seed.map((material, i) => ({
  id: i + 1,
  tenant_id: 1,
  family: null,
  hardware_kind: null,
  diameter_mm: null,
  pack_quantity: 1,
  capacity_kg: null,
  section: null,
  section_height_mm: null,
  texture: null,
  edge_band_mm: null,
  edge_band_material_id: null,
  ...material,
  created_at: timestamp,
  updated_at: timestamp,
}))

export const MDF_WHITE_15 = 1
export const MDF_FREIJO_18 = 2
export const MDF_BACK_6 = 3
export const TUBE_30 = 15
export const TUBE_20X40 = 16
export const ANGLE_1 = 17
export const GLASS_8 = 18
