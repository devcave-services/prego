<script setup lang="ts">
import type { SidebarTab } from '@/modules/furniture/designer/DesignerView'
import { LayoutGrid, List, Shapes } from '@lucide/vue'
import { computed } from 'vue'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useDesigner } from '@/modules/furniture/designer/Designer'
import { useMaterialsStore } from '@/stores'
import AddPalette from './AddPalette.vue'
import PartList from './PartList.vue'

/** The left side of the designer: pieces and modules to add, and the parts there already are. */
const designer = useDesigner()
const { draft, view, selection, analysis, parts } = designer
const { sidebarTab } = view
const { uids: selectedUids } = selection.parts
const { objectUid } = selection
const { levels } = analysis
const materials = useMaterialsStore()

/** Parts that open, marked in the list. */
const moving = computed(() => new Map(analysis.mechanisms.value.flatMap(m => m.part_uids.map(uid => [uid, m.kind] as const))))

const tabs = computed<Array<{ value: SidebarTab, label: string, icon: typeof List }>>(() => [
  { value: 'pieces', label: 'Peças', icon: Shapes },
  { value: 'modules', label: 'Módulos', icon: LayoutGrid },
  { value: 'list', label: draft.value.parts.length ? `Lista (${draft.value.parts.length})` : 'Lista', icon: List },
])
</script>

<template>
  <Tabs v-model="sidebarTab" class="flex h-full min-h-0 flex-col gap-0">
    <div class="border-b p-2">
      <TabsList class="grid h-auto! w-full grid-cols-3">
        <TabsTrigger v-for="t in tabs" :key="t.value" :value="t.value" class="h-auto flex-col gap-0.5 py-1.5 text-[11px] tabular-nums" :data-testid="`left-${t.value}`">
          <component :is="t.icon" class="size-4" />
          {{ t.label }}
        </TabsTrigger>
      </TabsList>
    </div>
    <TabsContent v-for="kind in (['pieces', 'modules'] as const)" :key="kind" :value="kind" class="mt-0 min-h-0 flex-1">
      <AddPalette :kind="kind" />
    </TabsContent>
    <TabsContent value="list" class="mt-0 min-h-0 flex-1">
      <PartList
        :parts="draft.parts"
        :materials="materials.byId"
        :selected-uids="selectedUids"
        :levels="levels"
        :moving="moving"
        :objects="draft.decorations"
        :selected-object-uid="objectUid"
        @add-model="view.open('models')"
        @select-object="uid => selection.selectObject(uid)"
        @object-menu="(uid, x, y) => designer.openObjectMenu(uid, x, y)"
        @select="(uid, add) => selection.pick(uid, add)"
        @menu="(uid, x, y) => designer.openPartMenu(uid, x, y)"
        @duplicate="parts.duplicate()"
        @remove="parts.remove()"
      />
    </TabsContent>
  </Tabs>
</template>
