<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import LoadGate from '@/components/LoadGate.vue'
import NotFound from '@/components/NotFound.vue'
import { useLoader } from '@/composables/useLoader'
import { blankFurniture, toFurnitureInput } from '@/domain/furniture'
import FurnitureDesigner from '@/modules/furniture/components/FurnitureDesigner.vue'
import { FurnitureSubject } from '@/modules/furniture/designer/DesignSubject'
import { useFurnitureModulesStore, useFurnitureStore, useMaterialsStore, usePartTemplatesStore, useSceneModelsStore } from '@/stores'

/** Opens the designer on a furniture. `/moveis/novo` is the pending draft (blank or generated). */
const route = useRoute()
const furniture = useFurnitureStore()
const loader = useLoader(furniture.load, useMaterialsStore().load, usePartTemplatesStore().load, useFurnitureModulesStore().load, useSceneModelsStore().load)

const id = route.params.id === 'novo' ? null : Number(route.params.id)
const subject = new FurnitureSubject(id)

const source = computed(() => {
  if (id === null)
    return toFurnitureInput(furniture.draft ?? blankFurniture())

  const saved = furniture.find(id)
  return saved ? toFurnitureInput(saved) : null
})
</script>

<template>
  <LoadGate :loader="loader" fullscreen>
    <FurnitureDesigner v-if="source" :source="source" :subject="subject" :furniture-id="id" />
    <NotFound v-else message="Móvel não encontrado." :back="subject.list" />
  </LoadGate>
</template>
