<script setup lang="ts">
import { LayoutGrid, List, Shapes } from '@lucide/vue'
import { computed } from 'vue'
import EditorTabs from '@/components/editor/EditorTabs.vue'
import { TabsContent } from '@/components/ui/tabs'
import { useDesigner } from '@/modules/furniture/designer/Designer'
import AddPalette from './AddPalette.vue'
import PartList from './PartList.vue'

/** The left side of the designer: pieces and modules to add, and the parts there already are. */
const { draft, view } = useDesigner()
const { sidebarTab } = view

const tabs = computed(() => [
  { value: 'pieces', label: 'Peças', icon: Shapes },
  { value: 'modules', label: 'Módulos', icon: LayoutGrid },
  { value: 'list', label: draft.value.parts.length ? `Lista (${draft.value.parts.length})` : 'Lista', icon: List },
] as const)
</script>

<template>
  <EditorTabs id="left" v-model="sidebarTab" :tabs="tabs">
    <TabsContent v-for="kind in (['pieces', 'modules'] as const)" :key="kind" :value="kind" class="mt-0 min-h-0 flex-1">
      <AddPalette :kind="kind" />
    </TabsContent>
    <TabsContent value="list" class="mt-0 min-h-0 flex-1">
      <PartList />
    </TabsContent>
  </EditorTabs>
</template>
