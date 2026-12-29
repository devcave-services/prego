<script setup lang="ts">
import { Camera, ClipboardList } from '@lucide/vue'
import EditorHeader from '@/components/editor/EditorHeader.vue'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { useHouseSession } from '@/modules/house/editor/HouseSession'

/** The bar on top of the house editor: name, undo, problems, cost, saving and the "more" menu. */
const house = useHouseSession()
const { draft, editor, view, report: { analysis, estimate, furniture } } = house
const { layout } = view
const back = { path: '/montagem', label: 'Plantas' }
</script>

<template>
  <EditorHeader
    :editor="editor"
    :layout="layout"
    :back="back"
    name-placeholder="Nome da planta"
    :problems="analysis"
    problems-title="Ver restrições"
    :cost="{ label: 'Custo dos móveis', title: 'Ver resumo', total: estimate.total }"
    @save="house.save()"
    @discard="house.discard()"
    @problems="view.inspect('analysis')"
    @cost="view.inspect('summary')"
  >
    <DropdownMenuItem :disabled="!furniture.length" data-testid="open-production" @select="house.openProduction()">
      <ClipboardList /> BOM e plano de corte…
    </DropdownMenuItem>
    <DropdownMenuItem :disabled="!draft.rooms.length" data-testid="open-render" @select="view.open('render')">
      <Camera /> Renderizar imagem…
    </DropdownMenuItem>
  </EditorHeader>
</template>
