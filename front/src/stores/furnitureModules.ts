import type { BuiltModule, FurnitureModuleInput } from '@/types'
import { defineStore } from 'pinia'
import { api } from '@/api'
import { CatalogCollection } from './CatalogCollection'

/**
 * The ready-made modules ("módulos"): the shared ones, built in the tenant's
 * materials, and the tenant's own.
 */
export const useFurnitureModulesStore = defineStore('furnitureModules', () => {
  const collection = new CatalogCollection<BuiltModule, FurnitureModuleInput>(api.furnitureModules, (a, b) => a.position - b.position || a.name.localeCompare(b.name, 'pt-BR'))

  /** The tenant's modules that were made in this material. */
  function usesMaterial(materialId: number): BuiltModule[] {
    return collection.items.value.filter(m => m.tenant_id !== null && (
      m.material_id === materialId
      || m.back_material_id === materialId
      || (!m.recipe && m.parts.some(p => p.material_id === materialId))
      || m.accessories.some(a => a.material_id === materialId)
    ))
  }

  return { ...collection.expose(), usesMaterial }
})
