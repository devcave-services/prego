<script setup lang="ts">
import { ArrowDownToLine, ArrowUpToLine, CopyPlus, RotateCw, Trash2 } from '@lucide/vue'
import { ref } from 'vue'
import EditorContextMenu from '@/components/editor/EditorContextMenu.vue'
import { DropdownMenuItem, DropdownMenuSeparator, DropdownMenuShortcut } from '@/components/ui/dropdown-menu'

/** The right-click menu of an imported model. */
defineProps<{ title: string }>()
const emit = defineEmits<{ duplicate: [], turn: [], rest: [on: 'below' | 'top'], remove: [] }>()

const menu = ref<InstanceType<typeof EditorContextMenu> | null>(null)
defineExpose({ show: (x: number, y: number) => menu.value?.show(x, y) })
</script>

<template>
  <EditorContextMenu ref="menu" :title="title" data-testid="object-menu">
    <DropdownMenuItem data-testid="object-menu-clone" @select="emit('duplicate')">
      <CopyPlus /> Clonar <DropdownMenuShortcut>Ctrl+D</DropdownMenuShortcut>
    </DropdownMenuItem>
    <DropdownMenuItem @select="emit('turn')">
      <RotateCw /> Girar 90° <DropdownMenuShortcut>R</DropdownMenuShortcut>
    </DropdownMenuItem>
    <DropdownMenuItem @select="emit('rest', 'below')">
      <ArrowDownToLine /> Apoiar no que está embaixo
    </DropdownMenuItem>
    <DropdownMenuItem @select="emit('rest', 'top')">
      <ArrowUpToLine /> Pôr em cima
    </DropdownMenuItem>
    <DropdownMenuSeparator />
    <DropdownMenuItem variant="destructive" data-testid="object-menu-remove" @select="emit('remove')">
      <Trash2 /> Remover <DropdownMenuShortcut>Del</DropdownMenuShortcut>
    </DropdownMenuItem>
  </EditorContextMenu>
</template>
