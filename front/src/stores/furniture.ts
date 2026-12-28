import type { Furniture, FurnitureInput } from '@/types'
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { api } from '@/api'
import { normalizeFurniture } from '@/domain/furniture'
import { ResourceCollection } from './ResourceCollection'

export const useFurnitureStore = defineStore('furniture', () => {
  const collection = new ResourceCollection<Furniture, FurnitureInput>(api.furniture, (a, b) => b.updated_at.localeCompare(a.updated_at))
  const { items } = collection

  /** A furniture not saved yet (blank or auto-generated) waiting for the designer. */
  const draft = ref<FurnitureInput | null>(null)
  /** What the user asked the assistant for in "Criar com assistente", sent once the designer opens. */
  const assistantRequest = ref<string | null>(null)

  const normalized = computed(() => items.value.map(normalizeFurniture))

  function usesMaterial(materialId: number): Furniture[] {
    return items.value.filter(f =>
      f.parts.some(p => p.material_id === materialId)
      || f.accessories.some(a => a.material_id === materialId),
    )
  }

  function clear() {
    collection.clear()
    draft.value = null
    assistantRequest.value = null
  }

  return { ...collection.expose(), recent: normalized, draft, assistantRequest, usesMaterial, clear }
})
