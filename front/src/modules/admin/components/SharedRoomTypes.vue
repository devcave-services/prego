<script setup lang="ts">
import type { RoomType, RoomTypeInput } from '@/types'
import { api } from '@/api'
import RoomTypeList from '@/components/catalog/RoomTypeList.vue'
import LoadGate from '@/components/LoadGate.vue'
import { useLoader } from '@/composables/useLoader'
import { ResourceCollection } from '@/stores/ResourceCollection'
import { useRoomTypesStore } from '@/stores'

/** The kinds of room every company filters the catalog by. */
const store = useRoomTypesStore()
const records = new ResourceCollection<RoomType, RoomTypeInput>(api.shared.roomTypes, (a, b) => a.position - b.position)
const loader = useLoader(records.load.bind(records))
const { items } = records

async function changing(action: Promise<unknown>) {
  await action
  await store.load(true)
}
</script>

<template>
  <LoadGate :loader="loader">
    <RoomTypeList
      :types="items"
      :create="input => changing(records.create(input))"
      :update="(id, input) => changing(records.update(id, input))"
      :remove="id => changing(records.remove(id))"
    />
  </LoadGate>
</template>
