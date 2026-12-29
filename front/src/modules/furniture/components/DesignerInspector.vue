<script setup lang="ts">
import { Activity, Armchair, Bolt, Box, ClipboardList, Receipt } from '@lucide/vue'
import { computed } from 'vue'
import EstimatePanel from '@/components/EstimatePanel.vue'
import EditorTabs from '@/components/editor/EditorTabs.vue'
import SceneObjectInspector from '@/components/models/SceneObjectInspector.vue'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { TabsContent } from '@/components/ui/tabs'
import { useDesigner } from '@/modules/furniture/designer/Designer'
import AnalysisPanel from './AnalysisPanel.vue'
import FasteningPanel from './FasteningPanel.vue'
import FurnitureDetails from './FurnitureDetails.vue'
import PartGroupProperties from './PartGroupProperties.vue'
import PartProperties from './PartProperties.vue'

/** The right side of the designer: the selected part or model, the furniture, its fastening, the analysis and the cost. */
const { subject, view, selection, analysis, parts, models } = useDesigner()
const { inspectorTab } = view
const { part, object } = selection
const { parts: selectedParts } = selection.parts
const { estimate, problems } = analysis

const tabs = computed(() => [
  { value: 'part', label: 'Peça', icon: Box },
  { value: 'details', label: subject.isModule ? 'Módulo' : 'Móvel', icon: Armchair },
  { value: 'fastening', label: 'Fixação', icon: Bolt },
  { value: 'analysis', label: 'Análise', icon: Activity, problems: problems.value },
  { value: 'estimate', label: 'Custo', icon: Receipt },
] as const)
</script>

<template>
  <EditorTabs v-model="inspectorTab" :tabs="tabs">
    <ScrollArea class="min-h-0 flex-1">
      <TabsContent value="part" class="mt-0">
        <PartProperties v-if="part" v-model="part" />
        <PartGroupProperties v-else-if="selectedParts.length > 1" />
        <SceneObjectInspector v-else-if="object" :key="object.uid" :object="object" :actions="models" />
        <div v-else class="text-muted-foreground space-y-2 p-4 text-sm">
          <p>Selecione uma peça na lista ou no modelo 3D. Com Ctrl ou Shift, o clique soma peças à seleção.</p>
          <p class="text-xs">
            Peças que se encostam viram ligações automaticamente: o Martellus escolhe a fixação
            (parafuso, minifix, cavilha, solda, dobradiça…), conta quantas e mostra onde vão. Em cada
            ligação dá para trocar o método, a quantidade e a medida.
          </p>
        </div>
      </TabsContent>
      <TabsContent value="details" class="mt-0">
        <FurnitureDetails />
      </TabsContent>
      <TabsContent value="fastening" class="mt-0 p-4">
        <FasteningPanel />
      </TabsContent>
      <TabsContent value="analysis" class="mt-0 p-4">
        <AnalysisPanel />
      </TabsContent>
      <TabsContent value="estimate" class="mt-0 grid gap-4 p-4">
        <Button variant="outline" size="sm" class="w-full" data-testid="estimate-open-production" @click="view.open('production')">
          <ClipboardList /> BOM e plano de corte
        </Button>
        <EstimatePanel
          :estimate="estimate"
          @select="uid => selection.inspect(uid)"
          @split="uid => parts.split(uid)"
          @fix-thickness="uid => parts.fitToMaterial(uid)"
        />
      </TabsContent>
    </ScrollArea>
  </EditorTabs>
</template>
