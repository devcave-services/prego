<script setup lang="ts">
import { Box, Camera, CircleAlert, ClipboardList, EllipsisVertical, PackagePlus, PanelLeft, PanelRight, Settings2, TriangleAlert } from '@lucide/vue'
import EditorHeader from '@/components/editor/EditorHeader.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuShortcut, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Separator } from '@/components/ui/separator'
import { formatCurrency } from '@/lib/format'
import { useDesigner } from '@/modules/furniture/designer/Designer'
import { useSettingsStore } from '@/stores'

/** The bar on top of the designer: name, undo, problems, cost, saving and the "more" menu. */
const designer = useDesigner()
const { draft, subject, view, catalog, editor: { history, state } } = designer
const { problems, estimate } = designer.analysis
const { layout } = view
const { canUndo, canRedo } = history
const settings = useSettingsStore()
</script>

<template>
  <EditorHeader
    v-model:name="draft.name"
    :back-to="subject.list.path"
    :back-label="subject.list.label"
    :name-placeholder="`Nome do ${subject.noun}`"
    :state="state"
    :can-undo="canUndo"
    :can-redo="canRedo"
    @undo="history.undo()"
    @redo="history.redo()"
    @save="designer.save()"
    @discard="designer.discard()"
  >
    <template #actions>
      <button
        v-if="problems.errors || problems.warnings"
        type="button"
        class="hover:bg-muted flex items-center gap-1.5 rounded-lg px-1.5 py-1"
        title="Ver análise"
        data-testid="problems"
        @click="view.inspect('analysis')"
      >
        <Badge v-if="problems.errors" variant="destructive" class="gap-1">
          <CircleAlert class="size-3" /> {{ problems.errors }}
        </Badge>
        <Badge v-if="problems.warnings" variant="outline" class="gap-1 border-amber-500/50 text-amber-700 dark:text-amber-400">
          <TriangleAlert class="size-3" /> {{ problems.warnings }}
        </Badge>
      </button>
      <button type="button" class="hover:bg-muted rounded-lg px-3 py-0.5 text-right" title="Ver orçamento" @click="view.inspect('estimate')">
        <span class="text-muted-foreground block text-[10px] leading-tight">Custo estimado</span>
        <span class="block text-sm leading-tight font-semibold tabular-nums" data-testid="total-cost">{{ formatCurrency(estimate.total, settings.settings.currency) }}</span>
      </button>
      <Separator orientation="vertical" class="h-5! self-center!" />
    </template>
    <template #menu>
      <DropdownMenu>
        <DropdownMenuTrigger as-child>
          <Button variant="ghost" size="icon-sm" aria-label="Mais opções" title="Mais opções" data-testid="more-menu">
            <EllipsisVertical />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" class="w-64">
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
          <DropdownMenuItem data-testid="manage-pieces" @select="catalog.openManager()">
            <Settings2 /> Gerenciar peças…
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem @select="layout?.toggle('left')">
            <PanelLeft /> {{ layout?.isOpen('left') ? 'Esconder' : 'Mostrar' }} painel esquerdo
            <DropdownMenuShortcut>[</DropdownMenuShortcut>
          </DropdownMenuItem>
          <DropdownMenuItem @select="layout?.toggle('right')">
            <PanelRight /> {{ layout?.isOpen('right') ? 'Esconder' : 'Mostrar' }} painel direito
            <DropdownMenuShortcut>]</DropdownMenuShortcut>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </template>
  </EditorHeader>
</template>
