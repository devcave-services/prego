import type { BuiltModule, FurnitureInput, PartTemplateEntry, RoomTypeEntry } from '@/types'
import { blankFurniture } from '@/domain/furniture'
import catalog from './catalog.json'

const timestamp = '2026-12-10T15:30:00.000Z'
const shared = (index: number) => ({ id: index + 1, tenant_id: null, origin: 'shared' as const, created_at: timestamp, updated_at: timestamp })

type Example = Pick<FurnitureInput, 'name'> & Partial<FurnitureInput>

const examples = catalog.examples as Example[]

/** What the application ships with, as the API sends it to a tenant that has the materials of these tests. */
export const modulesSeed = builtModules(catalog.modules)
/** The same modules, bigger and in thicker sheets. */
export const largerModulesSeed = builtModules(catalog.larger_modules)

export const piecesSeed = catalog.pieces.map((piece, i) => ({
  part_name: null,
  material_slot: 'main',
  material_id: null,
  width_mm: null,
  height_mm: null,
  depth_mm: null,
  behavior: 'none',
  hinge_edge: null,
  limit: null,
  clearance_mm: null,
  recipe: null,
  ...piece,
  ...shared(i),
})) as PartTemplateEntry[]

export const roomTypesSeed = catalog.room_types.map((type, i) => ({ ...type, ...shared(i) })) as RoomTypeEntry[]

export function moduleSeed(key: string): BuiltModule {
  return structuredClone(modulesSeed.find(m => m.key === key)!)
}

export function pieceSeed(key: string): PartTemplateEntry {
  return structuredClone(piecesSeed.find(p => p.key === key)!)
}

/** Furniture made by the API's recipes, such as "Mesa industrial". */
export function furnitureExample(name: string): FurnitureInput {
  return structuredClone({ ...blankFurniture(), ...examples.find(e => e.name === name)! })
}

function builtModules(modules: object[]): BuiltModule[] {
  return modules.map((module, i) => ({
    ...blankFurniture(),
    material_id: null,
    back_material_id: null,
    unavailable: null,
    ...module,
    ...shared(i),
  })) as unknown as BuiltModule[]
}
