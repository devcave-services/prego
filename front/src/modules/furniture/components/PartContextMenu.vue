<script setup lang="ts">
import type { PartAxis } from '@/domain/furniture'
import { BookmarkPlus, Camera, ClipboardList, ClipboardPaste, Copy, CopyPlus, Focus, PackagePlus, RotateCw, Scissors, SquareDashedMousePointer, Trash2, TriangleRight, Ungroup } from '@lucide/vue'
import { ref } from 'vue'
import EditorContextMenu from '@/components/editor/EditorContextMenu.vue'
import { DropdownMenuItem, DropdownMenuSeparator, DropdownMenuShortcut, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger } from '@/components/ui/dropdown-menu'

/** The right-click menu of the designer: of the selected parts, or of the empty space around them. */
defineProps<{
  /** Name of the part, or how many are selected. */
  title: string
  /** Selected parts; none when the click was on empty space. */
  count: number
  /** Parts in the furniture. */
  total: number
  /** Copied parts, ready to paste. */
  copied: number
}>()

const emit = defineEmits<{
  copy: []
  cut: []
  paste: []
  duplicate: []
  turn: [axis: PartAxis]
  /** Close the corners the parts form at an angle. */
  miter: []
  selectAlike: []
  selectAll: []
  saveTemplate: []
  /** The selected parts, or the whole furniture, as a module. */
  saveModule: []
  remove: []
  frame: []
  production: []
  render: []
}>()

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
      <DropdownMenuItem data-testid="menu-copy" @select="emit('copy')">
        <Copy /> Copiar <DropdownMenuShortcut>Ctrl+C</DropdownMenuShortcut>
      </DropdownMenuItem>
      <DropdownMenuItem data-testid="menu-cut" @select="emit('cut')">
        <Scissors /> Recortar <DropdownMenuShortcut>Ctrl+X</DropdownMenuShortcut>
      </DropdownMenuItem>
    </template>
    <DropdownMenuItem :disabled="!copied" data-testid="menu-paste" @select="emit('paste')">
      <ClipboardPaste /> {{ copied > 1 ? `Colar ${copied} peças` : 'Colar' }} <DropdownMenuShortcut>Ctrl+V</DropdownMenuShortcut>
    </DropdownMenuItem>
    <template v-if="count">
      <DropdownMenuItem data-testid="menu-clone" @select="emit('duplicate')">
        <CopyPlus /> {{ count > 1 ? 'Clonar peças' : 'Clonar peça' }} <DropdownMenuShortcut>Ctrl+D</DropdownMenuShortcut>
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuSub>
        <DropdownMenuSubTrigger data-testid="menu-turn">
          <RotateCw /> Girar 90°
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent class="w-56">
          <DropdownMenuItem v-for="a in AXES" :key="a.axis" :data-testid="`menu-turn-${a.axis}`" @select="emit('turn', a.axis)">
            {{ a.label }} <DropdownMenuShortcut v-if="a.shortcut">{{ a.shortcut }}</DropdownMenuShortcut>
          </DropdownMenuItem>
        </DropdownMenuSubContent>
      </DropdownMenuSub>
      <DropdownMenuItem v-if="count > 1" data-testid="menu-miter" @select="emit('miter')">
        <TriangleRight /> Unir em 45°
      </DropdownMenuItem>
      <DropdownMenuItem v-if="count > 1" data-testid="menu-save-module" @select="emit('saveModule')">
        <PackagePlus /> Salvar como módulo…
      </DropdownMenuItem>
      <template v-if="count === 1">
        <DropdownMenuItem data-testid="menu-alike" @select="emit('selectAlike')">
          <Ungroup /> Selecionar peças iguais
        </DropdownMenuItem>
        <DropdownMenuItem @select="emit('saveTemplate')">
          <BookmarkPlus /> Salvar na paleta de peças…
        </DropdownMenuItem>
      </template>
      <DropdownMenuSeparator />
      <DropdownMenuItem variant="destructive" data-testid="menu-remove" @select="emit('remove')">
        <Trash2 /> {{ count > 1 ? 'Excluir peças' : 'Excluir peça' }} <DropdownMenuShortcut>Del</DropdownMenuShortcut>
      </DropdownMenuItem>
    </template>
    <template v-else>
      <DropdownMenuItem :disabled="!total" data-testid="menu-select-all" @select="emit('selectAll')">
        <SquareDashedMousePointer /> Selecionar tudo <DropdownMenuShortcut>Ctrl+A</DropdownMenuShortcut>
      </DropdownMenuItem>
      <DropdownMenuItem @select="emit('frame')">
        <Focus /> Enquadrar <DropdownMenuShortcut>Home</DropdownMenuShortcut>
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem :disabled="!total" data-testid="menu-save-module" @select="emit('saveModule')">
        <PackagePlus /> Salvar tudo como módulo…
      </DropdownMenuItem>
      <DropdownMenuItem data-testid="menu-production" @select="emit('production')">
        <ClipboardList /> BOM e plano de corte…
      </DropdownMenuItem>
      <DropdownMenuItem :disabled="!total" @select="emit('render')">
        <Camera /> Renderizar imagem…
      </DropdownMenuItem>
    </template>
  </EditorContextMenu>
</template>
