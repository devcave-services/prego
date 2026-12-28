import type { House, HouseInput } from '@/types'
import { defineStore } from 'pinia'
import { api } from '@/api'
import { ResourceCollection } from './ResourceCollection'

export const useHousesStore = defineStore('houses', () => {
  const collection = new ResourceCollection<House, HouseInput>(api.houses, (a, b) => b.updated_at.localeCompare(a.updated_at))

  function usesFurniture(furnitureId: number): House[] {
    return collection.items.value.filter(h => h.placements.some(p => p.furniture_id === furnitureId))
  }

  return { ...collection.expose(), usesFurniture }
})
