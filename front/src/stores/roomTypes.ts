import type { RoomTypeEntry, RoomTypeInput } from '@/types'
import { defineStore } from 'pinia'
import { computed } from 'vue'
import { api } from '@/api'
import { roomIcon } from '@/lib/roomIcons'
import { CatalogCollection } from './CatalogCollection'

/** The kinds of room ("cômodos") that modules and pieces are meant for. */
export const useRoomTypesStore = defineStore('roomTypes', () => {
  const collection = new CatalogCollection<RoomTypeEntry, RoomTypeInput>(api.roomTypes, (a, b) => a.position - b.position || a.name.localeCompare(b.name, 'pt-BR'))
  const options = computed(() => collection.items.value.map(type => ({ value: type.key, label: type.name, icon: roomIcon(type.icon) })))

  return { ...collection.expose(), options }
})
