<script setup lang="ts">
import type { MenuHandle } from '@/composables/EditorView'
import RenderDialog from '@/components/RenderDialog.vue'
import ModelDialog from '@/components/models/ModelDialog.vue'
import SceneObjectMenu from '@/components/models/SceneObjectMenu.vue'
import { useHouseSession } from '@/modules/house/editor/HouseSession'
import { useFurnitureStore, useMaterialsStore } from '@/stores'
import { houseContent } from '@/three/render/content'
import HouseContextMenu from './HouseContextMenu.vue'
import HouseProduction from './HouseProduction.vue'

/** Everything that opens over the house editor: right-click menus and dialogs. */
const house = useHouseSession()
const { draft, plan, view, selection: { object, targetRoom }, models } = house
const catalog = useFurnitureStore()
const materials = useMaterialsStore()

const productionOpen = view.dialogState('production')
const renderOpen = view.dialogState('render')
const modelsOpen = view.dialogState('models')
</script>

<template>
  <HouseContextMenu :ref="menu => { house.planMenu.value = menu as MenuHandle | null }" />
  <SceneObjectMenu :ref="menu => { house.objectMenu.value = menu as MenuHandle | null }" :title="object?.name ?? 'Modelo 3D'" :actions="models" />

  <ModelDialog v-model:open="modelsOpen" :hint="`Entra ${targetRoom ? `em ${targetRoom.name}` : 'na planta'}, no chão. É só decoração: não entra no custo nem nas restrições.`" @insert="model => house.insertModel(model)" />
  <RenderDialog v-model:open="renderOpen" :name="draft.name" :build="({ fullWalls }) => houseContent(plan, catalog.byId, materials.byId, draft.lights, draft.objects, fullWalls)" />
  <HouseProduction v-if="productionOpen" v-model:open="productionOpen" />
</template>
