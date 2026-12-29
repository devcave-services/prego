<script setup lang="ts">
import type { InspectorTab } from '@/modules/furniture/designer/DesignerView'
import { Activity, Armchair, Bolt, Box, ClipboardList, Receipt } from '@lucide/vue'
import EstimatePanel from '@/components/EstimatePanel.vue'
import SceneObjectInspector from '@/components/models/SceneObjectInspector.vue'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useDesigner } from '@/modules/furniture/designer/Designer'
import { useMaterialsStore, useSettingsStore } from '@/stores'
import AnalysisPanel from './AnalysisPanel.vue'
import FasteningPanel from './FasteningPanel.vue'
import FurnitureDetails from './FurnitureDetails.vue'
import PartGroupProperties from './PartGroupProperties.vue'
import PartProperties from './PartProperties.vue'

/** The right side of the designer: the selected part or model, the furniture, its fastening, the analysis and the cost. */
const designer = useDesigner()
const { subject, draft, doc, objects, view, selection, analysis, parts, models, catalog } = designer
const { inspectorTab } = view
const { part, object, jointId, fixingUid } = selection
const { uids: selectedUids, parts: selectedParts } = selection.parts
const { report, estimate, problems, names, mechanisms } = analysis
const materials = useMaterialsStore()
const settings = useSettingsStore()

const tabs: Array<{ value: InspectorTab, label: string, icon: typeof Box }> = [
  { value: 'part', label: 'Peça', icon: Box },
  { value: 'details', label: subject.isModule ? 'Módulo' : 'Móvel', icon: Armchair },
  { value: 'fastening', label: 'Fixação', icon: Bolt },
  { value: 'analysis', label: 'Análise', icon: Activity },
  { value: 'estimate', label: 'Custo', icon: Receipt },
]
</script>

<template>
  <Tabs v-model="inspectorTab" class="flex min-h-0 flex-1 flex-col gap-0">
    <div class="border-b p-2">
      <TabsList class="grid h-auto! w-full grid-cols-5">
        <TabsTrigger
          v-for="t in tabs"
          :key="t.value"
          :value="t.value"
          class="relative h-auto flex-col gap-0.5 py-1.5 text-[11px]"
          :data-testid="`tab-${t.value}`"
        >
          <component :is="t.icon" class="size-4" />
          {{ t.label }}
          <span
            v-if="t.value === 'analysis' && (problems.errors || problems.warnings)"
            class="absolute top-1 right-2 size-1.5 rounded-full"
            :class="problems.errors ? 'bg-destructive' : 'bg-amber-500'"
          />
        </TabsTrigger>
      </TabsList>
    </div>
    <ScrollArea class="min-h-0 flex-1">
      <TabsContent value="part" class="mt-0">
        <PartProperties
          v-if="part"
          v-model="part"
          v-model:mechanisms="draft.mechanisms"
          :materials="materials.cuttable"
          :joints="report.joints"
          :names="names"
          :selected-joint-id="jointId"
          :parts="draft.parts"
          :resolved="mechanisms"
          :currency="settings.settings.currency"
          :fixings="report.fixings"
          :selected-fixing="fixingUid"
          @select-fixing="uid => fixingUid = uid"
          @place-fixing="designer.startFastening()"
          @select-joint="id => selection.toggleJoint(id)"
          @edit-joint="key => designer.editJoint(key)"
          @test="uid => designer.test(uid)"
          @save-template="catalog.pieceFromSelected()"
          @duplicate="parts.duplicate()"
          @remove="parts.remove()"
          @material="id => parts.setMaterial(part!.uid, id)"
          @fit-material="parts.fitToMaterial(part.uid)"
          @turn="(axis, degrees) => parts.turn(axis, degrees)"
          @trim-ends="parts.trimEnds(part.uid)"
        />
        <PartGroupProperties
          v-else-if="selectedParts.length > 1"
          :parts="selectedParts"
          :materials="materials.cuttable"
          :currency="settings.settings.currency"
          @resize="(axis, size, from) => parts.resize(axis, size, from)"
          @miter="parts.joinMitred()"
          @save-module="catalog.askModule(selectedUids)"
          @move="offset => parts.move(offset)"
          @turn="(axis, degrees) => parts.turn(axis, degrees)"
          @role="role => parts.setRole(role)"
          @material="(from, to) => parts.swapMaterial(selectedParts, from, to)"
          @duplicate="parts.duplicate()"
          @remove="parts.remove()"
        />
        <SceneObjectInspector
          v-else-if="object"
          :key="object.uid"
          :object="object"
          @update="patch => objects.update(object!.uid, patch)"
          @resize="(key, size) => objects.resize(object!.uid, key, size)"
          @rest="on => models.rest(on)"
          @duplicate="models.duplicate()"
          @remove="models.remove()"
        />
        <div v-else class="text-muted-foreground space-y-2 p-4 text-sm">
          <p>Selecione uma peça na lista ou no modelo 3D. Com Ctrl ou Shift, o clique soma peças à seleção.</p>
          <p class="text-xs">
            Peças que se encostam viram ligações automaticamente: o Martello escolhe a fixação
            (parafuso, minifix, cavilha, solda, dobradiça…), conta quantas e mostra onde vão. Em cada
            ligação dá para trocar o método, a quantidade e a medida.
          </p>
        </div>
      </TabsContent>
      <TabsContent value="details" class="mt-0">
        <FurnitureDetails
          v-model="draft"
          :materials="materials.cuttable"
          :accessory-materials="materials.accessories"
          :overridden="draft.joint_overrides.length"
          :currency="settings.settings.currency"
          :loads="settings.analysis.loads"
          :is-module="subject.isModule"
          @swap-material="(from, to) => parts.swapMaterial(draft.parts, from, to)"
          @clear-overrides="doc.clearOverrides()"
        />
      </TabsContent>
      <TabsContent value="fastening" class="mt-0 p-4">
        <FasteningPanel
          :analysis="report"
          :materials="materials.items"
          :names="names"
          :selected-joint-id="jointId"
          @select-joint="id => selection.toggleJoint(id)"
          @edit-joint="key => designer.editJoint(key)"
          @select-fixing="uid => selection.selectFixing(uid)"
          @place-fixing="designer.startFastening()"
          @apply="updates => parts.applyHardware(updates)"
        />
      </TabsContent>
      <TabsContent value="analysis" class="mt-0 p-4">
        <AnalysisPanel
          v-model:mounting="draft.mounting"
          v-model:load-profile="draft.load_profile"
          :analysis="report"
          :names="names"
          @select-part="uid => selection.inspect(uid)"
          @fix="shifts => parts.applyFixes(shifts)"
        />
      </TabsContent>
      <TabsContent value="estimate" class="mt-0 grid gap-4 p-4">
        <Button variant="outline" size="sm" class="w-full" data-testid="estimate-open-production" @click="view.open('production')">
          <ClipboardList /> BOM e plano de corte
        </Button>
        <EstimatePanel
          :estimate="estimate"
          :currency="settings.settings.currency"
          @select="uid => selection.inspect(uid)"
          @split="uid => parts.split(uid)"
          @fix-thickness="uid => parts.fitToMaterial(uid)"
        />
      </TabsContent>
    </ScrollArea>
  </Tabs>
</template>
