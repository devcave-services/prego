<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import LoadGate from '@/components/LoadGate.vue'
import NotFound from '@/components/NotFound.vue'
import HouseEditor from '@/modules/house/components/HouseEditor.vue'
import { useLoader } from '@/composables/useLoader'
import { toHouseInput } from '@/domain/house'
import { useFurnitureStore, useHousesStore, useMaterialsStore, useSceneModelsStore } from '@/stores'

/**
 * Loads what the house editor needs (the house, the furniture to place, the
 * materials they're made of), then hands a ready document to
 * `HouseEditor`.
 */
const route = useRoute()
const houses = useHousesStore()
const loader = useLoader(houses.load, useFurnitureStore().load, useMaterialsStore().load, useSceneModelsStore().load)

const houseId = Number(route.params.id)
const source = computed(() => {
  const saved = houses.find(houseId)
  return saved ? toHouseInput(saved) : null
})
</script>

<template>
  <LoadGate :loader="loader" fullscreen>
    <HouseEditor v-if="source" :source="source" :house-id="houseId" />
    <NotFound v-else message="Planta não encontrada." :back="{ label: 'Montagem da casa', path: '/montagem' }" />
  </LoadGate>
</template>
