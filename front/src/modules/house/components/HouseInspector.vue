<script setup lang="ts">
import { Activity, MousePointer2, Receipt } from '@lucide/vue'
import { computed } from 'vue'
import EditorTabs from '@/components/editor/EditorTabs.vue'
import SceneObjectInspector from '@/components/models/SceneObjectInspector.vue'
import { ScrollArea } from '@/components/ui/scroll-area'
import { TabsContent } from '@/components/ui/tabs'
import { useHouseSession } from '@/modules/house/editor/HouseSession'
import HouseAnalysisPanel from './HouseAnalysisPanel.vue'
import HouseSummary from './HouseSummary.vue'
import LightInspector from './LightInspector.vue'
import OpeningInspector from './OpeningInspector.vue'
import PlacementInspector from './PlacementInspector.vue'
import RoomInspector from './RoomInspector.vue'
import WallInspector from './WallInspector.vue'

/** The right side of the house editor: whatever is selected, the constraints and the summary. */
const { view, selection: { selected }, report, models } = useHouseSession()
const { inspectorTab } = view

const tabs = computed(() => [
  { value: 'selection', label: 'Seleção', icon: MousePointer2 },
  { value: 'analysis', label: 'Restrições', icon: Activity, problems: report.analysis.value },
  { value: 'summary', label: 'Resumo', icon: Receipt },
] as const)
</script>

<template>
  <EditorTabs v-model="inspectorTab" :tabs="tabs">
    <ScrollArea class="min-h-0 flex-1">
      <TabsContent value="selection" class="mt-0">
        <PlacementInspector v-if="selected?.kind === 'placement'" :item="selected.item" />
        <OpeningInspector v-else-if="selected?.kind === 'opening'" :opening="selected.opening" :room="selected.room" />
        <LightInspector v-else-if="selected?.kind === 'light'" :key="selected.light.uid" :light="selected.light" />
        <SceneObjectInspector v-else-if="selected?.kind === 'object'" :key="selected.object.uid" :object="selected.object" :actions="models" />
        <WallInspector v-else-if="selected?.kind === 'wall'" :wall="selected.wall" />
        <RoomInspector v-else-if="selected?.kind === 'room'" :room="selected.room" />
        <div v-else class="text-muted-foreground space-y-2 p-4 text-sm">
          <p>Clique num móvel, cômodo, porta, janela, luminária ou modelo 3D da planta.</p>
          <p class="text-xs">
            Móveis arrastados ficam dentro do cômodo e grudam na parede (ímã ligado). Gire pelo anel
            (<kbd>E</kbd>) ou de 90° em 90° (<kbd>R</kbd>). Para construir, use a barra embaixo da planta: desenhe cômodos e paredes e clique na parede onde fica cada porta ou janela.
          </p>
        </div>
      </TabsContent>
      <TabsContent value="analysis" class="mt-0 p-4">
        <HouseAnalysisPanel />
      </TabsContent>
      <TabsContent value="summary" class="mt-0 grid gap-4 p-4">
        <HouseSummary />
      </TabsContent>
    </ScrollArea>
  </EditorTabs>
</template>
