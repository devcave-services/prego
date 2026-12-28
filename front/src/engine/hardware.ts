import type { HardwareSize } from '@/domain/standards'
import type { FurnitureAccessory, HardwareKind, Material } from '@/types'
import type { FastenerLine } from './types'
import { sameSize } from '@/domain/standards'

export interface HardwareMatch {
  line: FastenerLine
  material: Material | null
}

export interface HardwareUpdate {
  material: Material
  /** Quantity in the material's own unit (boxes of 100, pairs…). */
  quantity: number
  lines: FastenerLine[]
}

/** The registered material that supplies a piece of hardware: the same kind and size, first the ones that say their size. */
export function hardwareFor(kind: HardwareKind, size: HardwareSize, materials: Iterable<Material>): Material | null {
  const told = (m: Material) => Number(size.diameter != null && m.diameter_mm !== null) + Number(size.length != null && m.length_mm !== null)
  const fitting = [...materials].filter(m => m.hardware_kind === kind && sameSize(size, { diameter: m.diameter_mm, length: m.length_mm }))

  return fitting.reduce<Material | null>((best, m) => !best || told(m) > told(best) ? m : best, null)
}

export function matchHardware(lines: FastenerLine[], materials: Material[]): HardwareMatch[] {
  return lines.map(line => ({ line, material: hardwareFor(line.kind, line.size, materials) }))
}

/** Groups matches by material and converts them to what has to be bought: whole packs. */
export function hardwareUpdates(matches: HardwareMatch[]): HardwareUpdate[] {
  const byMaterial = new Map<number, HardwareUpdate>()

  for (const { line, material } of matches) {
    if (!material)
      continue

    const entry = byMaterial.get(material.id) ?? { material, quantity: 0, lines: [] }
    entry.lines.push(line)
    byMaterial.set(material.id, entry)
  }

  return [...byMaterial.values()].map((entry) => {
    const pieces = entry.lines.reduce((sum, line) => sum + line.quantity, 0)

    return { ...entry, quantity: Math.ceil(pieces / entry.material.pack_quantity) }
  })
}

/** Replaces the quantities of the matched hardware, keeping every other accessory. */
export function applyHardware(accessories: FurnitureAccessory[], updates: HardwareUpdate[]): FurnitureAccessory[] {
  const result = accessories.filter(a => !updates.some(u => u.material.id === a.material_id))

  return [...result, ...updates.map(u => ({ material_id: u.material.id, quantity: u.quantity }))]
}
