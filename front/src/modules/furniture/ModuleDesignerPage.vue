<script setup lang="ts">
import type { FurnitureInput } from '@/types'
import { shallowRef } from 'vue'
import { useRoute } from 'vue-router'
import LoadGate from '@/components/LoadGate.vue'
import NotFound from '@/components/NotFound.vue'
import { useLoader } from '@/composables/useLoader'
import { furnitureFromModule } from '@/domain/modules'
import FurnitureDesigner from '@/modules/furniture/components/FurnitureDesigner.vue'
import { ModuleSubject } from '@/modules/furniture/designer/DesignSubject'
import { useFurnitureModulesStore, useMaterialsStore, usePartTemplatesStore, useSceneModelsStore } from '@/stores'

/** Opens the designer on a module of the catalog, by the key it keeps when the tenant changes it. */
const route = useRoute()
const modules = useFurnitureModulesStore()
const opened = shallowRef<{ subject: ModuleSubject, source: FurnitureInput } | null>(null)

const loader = useLoader(async () => {
  await Promise.all([modules.load(), useMaterialsStore().load(), usePartTemplatesStore().load(), useSceneModelsStore().load()])

  const module = modules.named(String(route.params.key))
  opened.value = module ? { subject: new ModuleSubject(module), source: furnitureFromModule(module) } : null
})
</script>

<template>
  <LoadGate :loader="loader" fullscreen>
    <FurnitureDesigner v-if="opened" :source="opened.source" :subject="opened.subject" />
    <NotFound v-else message="Módulo não encontrado." :back="{ label: 'Módulos', path: '/modulos' }" />
  </LoadGate>
</template>
