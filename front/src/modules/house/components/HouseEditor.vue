<script setup lang="ts">
import type { LayoutHandle } from '@/composables/EditorView'
import type { HouseInput } from '@/types'
import EditorLayout from '@/components/editor/EditorLayout.vue'
import { HouseSession, provideHouseSession } from '@/modules/house/editor/HouseSession'
import { useHouseShortcuts } from '@/modules/house/editor/useHouseShortcuts'
import HouseDialogs from './HouseDialogs.vue'
import HouseHeader from './HouseHeader.vue'
import HouseInspector from './HouseInspector.vue'
import HouseSidebar from './HouseSidebar.vue'
import HouseStatusBar from './HouseStatusBar.vue'
import HouseViewport from './HouseViewport.vue'

/**
 * The full-screen house editor: furniture catalogue and rooms on the left, the
 * plan in 3D or 2D in the middle, and the inspector on the right. The panels
 * share one `HouseSession`.
 */
const props = defineProps<{ source: HouseInput, houseId: number }>()

const session = provideHouseSession(new HouseSession(props.source, props.houseId))

useHouseShortcuts(session)
</script>

<template>
  <EditorLayout
    id="house"
    :ref="handle => { session.view.layout.value = handle as LayoutHandle | null }"
    :right-size="352"
    shortcuts="1/2 3D ou planta · C cômodo · P parede · O porta · J janela · L vão · I luz · N noite · X demolir · E girar · R 90° · M ímã · A avisos · W paredes · Del remover · Ctrl+C/V copiar e colar"
  >
    <template #header>
      <HouseHeader />
    </template>
    <template #left>
      <HouseSidebar />
    </template>
    <HouseViewport />
    <template #right>
      <HouseInspector />
    </template>
    <template #status>
      <HouseStatusBar />
    </template>
    <template #dialogs>
      <HouseDialogs />
    </template>
  </EditorLayout>
</template>
