import type { Material, MaterialInput } from '@/types'
import { defineStore } from 'pinia'
import { computed } from 'vue'
import { api } from '@/api'
import { MaterialSpec } from '@/domain/material'
import { useFurnitureModulesStore } from './furnitureModules'
import { ResourceCollection } from './ResourceCollection'

export const useMaterialsStore = defineStore('materials', () => {
  const collection = new ResourceCollection<Material, MaterialInput>(api.materials, (a, b) => a.name.localeCompare(b.name, 'pt-BR'))
  const { items } = collection

  const stockValue = computed(() => items.value.reduce((sum, m) => sum + Number(m.unit_price) * m.stock_quantity, 0))

  /** Materials that can be cut into furniture parts (sheets, lumber, tubes, profiles). */
  const cuttable = computed(() => items.value.filter(m => MaterialSpec.of(m).isCuttable))

  /** Materials used as accessories (no geometry). */
  const accessories = computed(() => items.value.filter(m => !MaterialSpec.of(m).isCuttable))

  /** The modules are built in the materials there are... */
  function rebuildingModules<Args extends unknown[], Result>(change: (...args: Args) => Promise<Result>) {
    return async (...args: Args) => {
      const result = await change(...args)
      useFurnitureModulesStore().expire()

      return result
    }
  }

  const { create, update, remove, ...exposed } = collection.expose()

  return { ...exposed, create: rebuildingModules(create), update: rebuildingModules(update), remove: rebuildingModules(remove), stockValue, cuttable, accessories }
})
