<script setup lang="ts">
import type { ObjectActions } from '@/composables/ObjectActions'
import { ArrowDownToLine, ArrowUpToLine, CopyPlus, RotateCw, Trash2 } from '@lucide/vue'
import { ref } from 'vue'
import EditorContextMenu from '@/components/editor/EditorContextMenu.vue'
import { DropdownMenuItem, DropdownMenuSeparator, DropdownMenuShortcut } from '@/components/ui/dropdown-menu'

/** The right-click menu of an imported model. */
defineProps<{ title: string, actions: ObjectActions }>()

const menu = ref<InstanceType<typeof EditorContextMenu> | null>(null)
defineExpose({ show: (x: number, y: number) => menu.value?.show(x, y) })
</script>

<template>
  <EditorContextMenu ref="menu" :title="title" data-testid="object-menu">
    <DropdownMenuItem data-testid="object-menu-clone" @select="actions.duplicate()">
      <CopyPlus /> Clonar <DropdownMenuShortcut>Ctrl+D</DropdownMenuShortcut>
    </DropdownMenuItem>
    <DropdownMenuItem @select="actions.turn()">
      <RotateCw /> Girar 90° <DropdownMenuShortcut>R</DropdownMenuShortcut>
    </DropdownMenuItem>
    <DropdownMenuItem @select="actions.rest('below')">
      <ArrowDownToLine /> Apoiar no que está embaixo
    </DropdownMenuItem>
    <DropdownMenuItem @select="actions.rest('top')">
      <ArrowUpToLine /> Pôr em cima
    </DropdownMenuItem>
    <DropdownMenuSeparator />
    <DropdownMenuItem variant="destructive" data-testid="object-menu-remove" @select="actions.remove()">
      <Trash2 /> Remover <DropdownMenuShortcut>Del</DropdownMenuShortcut>
    </DropdownMenuItem>
  </EditorContextMenu>
</template>
