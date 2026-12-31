<script setup lang="ts">
import { Box, Camera, ClipboardList, FileDown, PackagePlus, Settings2 } from '@lucide/vue'
import EditorHeader from '@/components/editor/EditorHeader.vue'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { useAttempt } from '@/composables/useAttempt'
import { useDesigner } from '@/modules/furniture/designer/Designer'
import { exportFurniture } from '@/modules/furniture/furnitureTransfer'

/** The bar on top of the designer: name, undo, problems, cost, saving and the "more" menu. */
const designer = useDesigner()
const { draft, doc, subject, view, catalog, editor, analysis: { problems, estimate } } = designer
const { layout } = view
const { attempt } = useAttempt()

/** As it is on the screen, saved or not. */
function exportDraft() {
  void attempt('Não foi possível exportar.', () => exportFurniture([doc.value.toInput()], draft.value.name))
}
</script>

<template>
  <EditorHeader
    :editor="editor"
    :layout="layout"
    :back="subject.list"
    :name-placeholder="`Nome do ${subject.noun}`"
    :problems="problems"
    problems-title="Ver análise"
    :cost="{ label: 'Custo estimado', title: 'Ver orçamento', total: estimate.total }"
    @save="designer.save()"
    @discard="designer.discard()"
    @problems="view.inspect('analysis')"
    @cost="view.inspect('estimate')"
  >
    <DropdownMenuItem data-testid="open-production" @select="view.open('production')">
      <ClipboardList /> BOM e plano de corte…
    </DropdownMenuItem>
    <DropdownMenuItem :disabled="!draft.parts.length" data-testid="open-render" @select="view.open('render')">
      <Camera /> Renderizar imagem…
    </DropdownMenuItem>
    <DropdownMenuItem @select="view.open('models')">
      <Box /> Adicionar modelo 3D…
    </DropdownMenuItem>
    <DropdownMenuItem v-if="!subject.isModule" :disabled="!draft.parts.length" data-testid="open-save-module" @select="catalog.askModule(null)">
      <PackagePlus /> Salvar como módulo…
    </DropdownMenuItem>
    <DropdownMenuItem v-if="!subject.isModule" :disabled="!draft.parts.length" data-testid="export-furniture" @select="exportDraft">
      <FileDown /> Exportar móvel
    </DropdownMenuItem>
    <DropdownMenuItem data-testid="manage-pieces" @select="catalog.openManager()">
      <Settings2 /> Gerenciar peças…
    </DropdownMenuItem>
  </EditorHeader>
</template>
