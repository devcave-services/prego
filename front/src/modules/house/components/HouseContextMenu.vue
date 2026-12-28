<script setup lang="ts">
import type { HouseSelection } from '@/modules/house/components/HouseViewport.vue'
import type { BuildTool } from '@/modules/house/buildTools'
import type { OpeningKind } from '@/types'
import { AppWindow, BrickWall, Camera, ClipboardList, ClipboardPaste, Copy, CopyPlus, DoorOpen, Focus, Lightbulb, Power, PanelTop, RectangleHorizontal, RotateCw, SquareDashed, Trash2 } from '@lucide/vue'
import { ref } from 'vue'
import EditorContextMenu from '@/components/editor/EditorContextMenu.vue'
import { DropdownMenuItem, DropdownMenuSeparator, DropdownMenuShortcut } from '@/components/ui/dropdown-menu'

/** The right-click menu of the plan: of the furniture, room, opening or wall under the pointer, or of the empty space. */
defineProps<{
  title: string
  kind: HouseSelection['kind'] | null
  canPaste: boolean
  /** Whether there is furniture to list (in the room, when it's a room's menu). */
  hasFurniture: boolean
}>()

const emit = defineEmits<{
  copy: []
  paste: []
  duplicate: []
  rotate: []
  againstWall: []
  remove: []
  addOpening: [kind: OpeningKind]
  /** Spread ceiling lights over the room. */
  light: []
  toggleLight: []
  build: [tool: BuildTool]
  production: []
  render: []
  frame: []
}>()

const menu = ref<InstanceType<typeof EditorContextMenu> | null>(null)
defineExpose({ show: (x: number, y: number) => menu.value?.show(x, y) })
</script>

<template>
  <EditorContextMenu ref="menu" :title="title" data-testid="house-menu">
    <DropdownMenuItem v-if="kind === 'placement'" data-testid="menu-copy" @select="emit('copy')">
      <Copy /> Copiar <DropdownMenuShortcut>Ctrl+C</DropdownMenuShortcut>
    </DropdownMenuItem>
    <DropdownMenuItem v-if="kind !== 'opening' && kind !== 'wall' && kind !== 'light'" :disabled="!canPaste" data-testid="menu-paste" @select="emit('paste')">
      <ClipboardPaste /> {{ kind === 'room' ? 'Colar neste cômodo' : 'Colar' }} <DropdownMenuShortcut>Ctrl+V</DropdownMenuShortcut>
    </DropdownMenuItem>
    <template v-if="kind === 'light'">
      <DropdownMenuItem data-testid="menu-toggle-light" @select="emit('toggleLight')">
        <Power /> Acender / apagar
      </DropdownMenuItem>
      <DropdownMenuItem data-testid="menu-clone" @select="emit('duplicate')">
        <CopyPlus /> Clonar <DropdownMenuShortcut>Ctrl+D</DropdownMenuShortcut>
      </DropdownMenuItem>
    </template>
    <template v-if="kind === 'placement'">
      <DropdownMenuItem data-testid="menu-clone" @select="emit('duplicate')">
        <CopyPlus /> Clonar <DropdownMenuShortcut>Ctrl+D</DropdownMenuShortcut>
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem @select="emit('rotate')">
        <RotateCw /> Girar 90° <DropdownMenuShortcut>R</DropdownMenuShortcut>
      </DropdownMenuItem>
      <DropdownMenuItem @select="emit('againstWall')">
        <PanelTop /> Encostar na parede
      </DropdownMenuItem>
    </template>
    <template v-else-if="kind === 'room'">
      <DropdownMenuSeparator />
      <DropdownMenuItem data-testid="menu-door" @select="emit('addOpening', 'door')">
        <DoorOpen /> Adicionar porta
      </DropdownMenuItem>
      <DropdownMenuItem @select="emit('addOpening', 'window')">
        <AppWindow /> Adicionar janela
      </DropdownMenuItem>
      <DropdownMenuItem @select="emit('addOpening', 'passage')">
        <SquareDashed /> Adicionar vão
      </DropdownMenuItem>
      <DropdownMenuItem data-testid="menu-light-room" @select="emit('light')">
        <Lightbulb /> Iluminar cômodo
      </DropdownMenuItem>
    </template>
    <template v-else-if="!kind">
      <DropdownMenuSeparator />
      <DropdownMenuItem data-testid="menu-draw-room" @select="emit('build', 'room')">
        <RectangleHorizontal /> Desenhar cômodo <DropdownMenuShortcut>C</DropdownMenuShortcut>
      </DropdownMenuItem>
      <DropdownMenuItem @select="emit('build', 'wall')">
        <BrickWall /> Desenhar parede <DropdownMenuShortcut>P</DropdownMenuShortcut>
      </DropdownMenuItem>
      <DropdownMenuItem @select="emit('build', 'light')">
        <Lightbulb /> Colocar luminária <DropdownMenuShortcut>I</DropdownMenuShortcut>
      </DropdownMenuItem>
    </template>
    <template v-if="kind !== 'opening' && kind !== 'wall' && kind !== 'light'">
      <DropdownMenuSeparator />
      <DropdownMenuItem :disabled="!hasFurniture" data-testid="menu-production" @select="emit('production')">
        <ClipboardList /> {{ kind === 'placement' ? 'BOM deste móvel…' : kind === 'room' ? 'BOM deste cômodo…' : 'BOM de todos os móveis…' }}
      </DropdownMenuItem>
    </template>
    <template v-if="!kind">
      <DropdownMenuItem @select="emit('render')">
        <Camera /> Renderizar imagem…
      </DropdownMenuItem>
      <DropdownMenuItem @select="emit('frame')">
        <Focus /> Enquadrar <DropdownMenuShortcut>Home</DropdownMenuShortcut>
      </DropdownMenuItem>
    </template>
    <template v-else>
      <DropdownMenuSeparator v-if="kind === 'placement' || kind === 'room' || kind === 'light'" />
      <DropdownMenuItem variant="destructive" data-testid="menu-remove" @select="emit('remove')">
        <Trash2 /> {{ kind === 'room' ? 'Excluir cômodo' : 'Remover' }} <DropdownMenuShortcut v-if="kind !== 'room'">Del</DropdownMenuShortcut>
      </DropdownMenuItem>
    </template>
  </EditorContextMenu>
</template>
