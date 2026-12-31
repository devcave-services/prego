<script setup lang="ts">
import type { PartAxis } from '@/domain/furniture'
import { BookmarkPlus, Camera, ClipboardList, ClipboardPaste, Copy, CopyPlus, Focus, Layers2, PackagePlus, RotateCw, Scissors, SquareDashedMousePointer, Trash2, TriangleRight, Ungroup } from '@lucide/vue'
import { computed, ref } from 'vue'
import EditorContextMenu from '@/components/editor/EditorContextMenu.vue'
import { DropdownMenuItem, DropdownMenuSeparator, DropdownMenuShortcut, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger } from '@/components/ui/dropdown-menu'
import { useDesigner } from '@/modules/furniture/designer/Designer'
import { partClipboard } from '@/modules/furniture/designer/partClipboard'

/** The right-click menu of the designer: of the selected parts, or of the empty space around them. */
const { draft, view, selection, parts, catalog } = useDesigner()
const { part } = selection
const { uids } = selection.parts
const { count: copied } = partClipboard

const count = computed(() => uids.value.length)
const total = computed(() => draft.value.parts.length)
const title = computed(() => part.value?.name ?? (count.value ? `${count.value} peças` : draft.value.name || 'Móvel'))

const AXES: Array<{ axis: PartAxis, label: string, shortcut?: string }> = [
  { axis: 1, label: 'Em pé (eixo Y)', shortcut: 'R' },
  { axis: 0, label: 'Para a frente (eixo X)', shortcut: 'Shift+R' },
  { axis: 2, label: 'De lado (eixo Z)' },
]

const menu = ref<InstanceType<typeof EditorContextMenu> | null>(null)
defineExpose({ show: (x: number, y: number) => menu.value?.show(x, y) })
</script>

<template>
  <EditorContextMenu ref="menu" :title="title" data-testid="part-menu">
    <template v-if="count">
      <DropdownMenuItem data-testid="menu-copy" @select="parts.copy()">
        <Copy /> Copiar <DropdownMenuShortcut>Ctrl+C</DropdownMenuShortcut>
      </DropdownMenuItem>
      <DropdownMenuItem data-testid="menu-cut" @select="parts.cut()">
        <Scissors /> Recortar <DropdownMenuShortcut>Ctrl+X</DropdownMenuShortcut>
      </DropdownMenuItem>
    </template>
    <DropdownMenuItem :disabled="!copied" data-testid="menu-paste" @select="parts.paste()">
      <ClipboardPaste /> {{ copied > 1 ? `Colar ${copied} peças` : 'Colar' }} <DropdownMenuShortcut>Ctrl+V</DropdownMenuShortcut>
    </DropdownMenuItem>
    <DropdownMenuItem :disabled="!copied" data-testid="menu-paste-in-place" @select="parts.pasteInPlace()">
      <Layers2 /> Colar no lugar <DropdownMenuShortcut>Ctrl+Shift+V</DropdownMenuShortcut>
    </DropdownMenuItem>
    <template v-if="count">
      <DropdownMenuItem data-testid="menu-clone" @select="parts.duplicate()">
        <CopyPlus /> {{ count > 1 ? 'Clonar peças' : 'Clonar peça' }} <DropdownMenuShortcut>Ctrl+D</DropdownMenuShortcut>
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuSub>
        <DropdownMenuSubTrigger data-testid="menu-turn">
          <RotateCw /> Girar 90°
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent class="w-56">
          <DropdownMenuItem v-for="a in AXES" :key="a.axis" :data-testid="`menu-turn-${a.axis}`" @select="parts.turn(a.axis)">
            {{ a.label }} <DropdownMenuShortcut v-if="a.shortcut">{{ a.shortcut }}</DropdownMenuShortcut>
          </DropdownMenuItem>
        </DropdownMenuSubContent>
      </DropdownMenuSub>
      <DropdownMenuItem v-if="count > 1" data-testid="menu-miter" @select="parts.joinMitred()">
        <TriangleRight /> Unir em 45°
      </DropdownMenuItem>
      <DropdownMenuItem v-if="count > 1" data-testid="menu-save-module" @select="catalog.askModule(count ? uids : null)">
        <PackagePlus /> Salvar como módulo…
      </DropdownMenuItem>
      <template v-if="count === 1">
        <DropdownMenuItem data-testid="menu-alike" @select="selection.selectAlike()">
          <Ungroup /> Selecionar peças iguais
        </DropdownMenuItem>
        <DropdownMenuItem @select="catalog.pieceFromSelected()">
          <BookmarkPlus /> Salvar na paleta de peças…
        </DropdownMenuItem>
      </template>
      <DropdownMenuSeparator />
      <DropdownMenuItem variant="destructive" data-testid="menu-remove" @select="parts.remove()">
        <Trash2 /> {{ count > 1 ? 'Excluir peças' : 'Excluir peça' }} <DropdownMenuShortcut>Del</DropdownMenuShortcut>
      </DropdownMenuItem>
    </template>
    <template v-else>
      <DropdownMenuItem :disabled="!total" data-testid="menu-select-all" @select="selection.selectAll()">
        <SquareDashedMousePointer /> Selecionar tudo <DropdownMenuShortcut>Ctrl+A</DropdownMenuShortcut>
      </DropdownMenuItem>
      <DropdownMenuItem @select="view.frame()">
        <Focus /> Enquadrar <DropdownMenuShortcut>Home</DropdownMenuShortcut>
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem :disabled="!total" data-testid="menu-save-module" @select="catalog.askModule(count ? uids : null)">
        <PackagePlus /> Salvar tudo como módulo…
      </DropdownMenuItem>
      <DropdownMenuItem data-testid="menu-production" @select="view.open('production')">
        <ClipboardList /> BOM e plano de corte…
      </DropdownMenuItem>
      <DropdownMenuItem :disabled="!total" @select="view.open('render')">
        <Camera /> Renderizar imagem…
      </DropdownMenuItem>
    </template>
  </EditorContextMenu>
</template>
