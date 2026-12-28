import type { FastenerLine } from '@/engine'
import type { Furniture, FurnitureAccessory, FurniturePart, Material, Settings } from '@/types'
import { analysisSettings, analyzeFurniture } from '@/engine'
import { estimateFurniture } from '@/lib/estimate'
import { BillOfMaterials } from './BillOfMaterials'

/** One piece of furniture to build. The same furniture can come several times, with a uid each. */
export interface BatchItem {
  uid: string
  furniture: Furniture
}

/**
 * Several pieces of furniture built together: one cut list, one purchase and
 * one cut plan for all of them, so offcuts of one are used in the next and
 * equal parts of different furniture share a line.
 */
export class ProductionBatch {
  readonly items: BatchItem[]
  readonly bom: BillOfMaterials

  constructor(items: BatchItem[], materials: Material[], settings: Settings) {
    this.items = items
    const byId = new Map(materials.map(m => [m.id, m]))
    const origins = new Map<string, string>()
    const parts: FurniturePart[] = []
    const accessories: FurnitureAccessory[] = []
    const fasteners = new Map<string, FastenerLine>()
    const predicted = new Map<number, FastenerLine[]>()

    for (const { uid, furniture } of items) {
      for (const part of furniture.parts) {
        // Two of the same furniture have the same part uids: here every part needs its own...
        const own = { ...part, uid: `${uid}/${part.uid}` }
        parts.push(own)
        origins.set(own.uid, furniture.name)
      }

      for (const accessory of furniture.accessories) {
        const known = accessories.find(a => a.material_id === accessory.material_id)
        if (known)
          known.quantity += accessory.quantity
        else
          accessories.push({ ...accessory })
      }

      const lines = predicted.get(furniture.id) ?? analyzeFurniture(furniture, byId, analysisSettings(settings)).fasteners
      predicted.set(furniture.id, lines)
      for (const line of lines) {
        const key = `${line.kind}|${line.spec}`
        fasteners.set(key, { ...line, quantity: line.quantity + (fasteners.get(key)?.quantity ?? 0) })
      }
    }

    this.bom = BillOfMaterials.build({
      furniture: { parts, accessories },
      materials,
      estimate: estimateFurniture({ parts, accessories }, materials, settings),
      fasteners: [...fasteners.values()],
      origins,
    })
  }

  /** What is being built, equal furniture counted together. */
  get furniture(): Array<{ name: string, quantity: number }> {
    const counts = new Map<number, { name: string, quantity: number }>()
    for (const { furniture } of this.items) {
      const known = counts.get(furniture.id)
      counts.set(furniture.id, { name: furniture.name, quantity: (known?.quantity ?? 0) + 1 })
    }

    return [...counts.values()].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { numeric: true }))
  }
}
