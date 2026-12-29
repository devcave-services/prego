<script setup lang="ts">
import { AppWindow, BrickWall, Camera, ClipboardList, ClipboardPaste, Copy, CopyPlus, DoorOpen, Focus, Lightbulb, Power, PanelTop, RectangleHorizontal, RotateCw, SquareDashed, Trash2 } from '@lucide/vue'
import { computed, ref } from 'vue'
import EditorContextMenu from '@/components/editor/EditorContextMenu.vue'
import { DropdownMenuItem, DropdownMenuSeparator, DropdownMenuShortcut } from '@/components/ui/dropdown-menu'
import { useHouseSession } from '@/modules/house/editor/HouseSession'
import { placementClipboard } from '@/modules/house/editor/placementClipboard'

/** The right-click menu of the plan: of the furniture, room, opening or wall under the pointer, or of the empty space. */
const house = useHouseSession()
const { draft, doc, view, selection, placements, building, lights } = house
const { selected, label, room } = selection
const { filled: canPaste } = placementClipboard

const kind = computed(() => selected.value?.kind ?? null)
/** Whether there is furniture to list (in the room, when it's a room's menu). */
const hasFurniture = computed(() => (room.value ? house.furnitureIn(room.value.uid) : house.report.furniture.value).length > 0)

function toggleLight() {
  const light = selection.light.value
  if (light)
    doc.value.updateLight(light.uid, { on: !light.on })
}

const menu = ref<InstanceType<typeof EditorContextMenu> | null>(null)
defineExpose({ show: (x: number, y: number) => menu.value?.show(x, y) })
</script>

<template>
  <EditorContextMenu ref="menu" :title="label ?? (draft.name || 'Planta')" data-testid="house-menu">
    <DropdownMenuItem v-if="kind === 'placement'" data-testid="menu-copy" @select="placements.copy()">
      <Copy /> Copiar <DropdownMenuShortcut>Ctrl+C</DropdownMenuShortcut>
    </DropdownMenuItem>
    <DropdownMenuItem v-if="kind !== 'opening' && kind !== 'wall' && kind !== 'light'" :disabled="!canPaste" data-testid="menu-paste" @select="placements.paste()">
      <ClipboardPaste /> {{ kind === 'room' ? 'Colar neste cômodo' : 'Colar' }} <DropdownMenuShortcut>Ctrl+V</DropdownMenuShortcut>
    </DropdownMenuItem>
    <template v-if="kind === 'light'">
      <DropdownMenuItem data-testid="menu-toggle-light" @select="toggleLight">
        <Power /> Acender / apagar
      </DropdownMenuItem>
      <DropdownMenuItem data-testid="menu-clone" @select="house.duplicateSelected()">
        <CopyPlus /> Clonar <DropdownMenuShortcut>Ctrl+D</DropdownMenuShortcut>
      </DropdownMenuItem>
    </template>
    <template v-if="kind === 'placement'">
      <DropdownMenuItem data-testid="menu-clone" @select="house.duplicateSelected()">
        <CopyPlus /> Clonar <DropdownMenuShortcut>Ctrl+D</DropdownMenuShortcut>
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem @select="placements.turn(90)">
        <RotateCw /> Girar 90° <DropdownMenuShortcut>R</DropdownMenuShortcut>
      </DropdownMenuItem>
      <DropdownMenuItem @select="placements.againstWall()">
        <PanelTop /> Encostar na parede
      </DropdownMenuItem>
    </template>
    <template v-else-if="kind === 'room'">
      <DropdownMenuSeparator />
      <DropdownMenuItem data-testid="menu-door" @select="building.addOpening('door')">
        <DoorOpen /> Adicionar porta
      </DropdownMenuItem>
      <DropdownMenuItem @select="building.addOpening('window')">
        <AppWindow /> Adicionar janela
      </DropdownMenuItem>
      <DropdownMenuItem @select="building.addOpening('passage')">
        <SquareDashed /> Adicionar vão
      </DropdownMenuItem>
      <DropdownMenuItem data-testid="menu-light-room" @select="lights.fillRoom('ceiling')">
        <Lightbulb /> Iluminar cômodo
      </DropdownMenuItem>
    </template>
    <template v-else-if="!kind">
      <DropdownMenuSeparator />
      <DropdownMenuItem data-testid="menu-draw-room" @select="view.tool.value = 'room'">
        <RectangleHorizontal /> Desenhar cômodo <DropdownMenuShortcut>C</DropdownMenuShortcut>
      </DropdownMenuItem>
      <DropdownMenuItem @select="view.tool.value = 'wall'">
        <BrickWall /> Desenhar parede <DropdownMenuShortcut>P</DropdownMenuShortcut>
      </DropdownMenuItem>
      <DropdownMenuItem @select="view.tool.value = 'light'">
        <Lightbulb /> Colocar luminária <DropdownMenuShortcut>I</DropdownMenuShortcut>
      </DropdownMenuItem>
    </template>
    <template v-if="kind !== 'opening' && kind !== 'wall' && kind !== 'light'">
      <DropdownMenuSeparator />
      <DropdownMenuItem :disabled="!hasFurniture" data-testid="menu-production" @select="house.openProduction(true)">
        <ClipboardList /> {{ kind === 'placement' ? 'BOM deste móvel…' : kind === 'room' ? 'BOM deste cômodo…' : 'BOM de todos os móveis…' }}
      </DropdownMenuItem>
    </template>
    <template v-if="!kind">
      <DropdownMenuItem @select="view.open('render')">
        <Camera /> Renderizar imagem…
      </DropdownMenuItem>
      <DropdownMenuItem @select="view.frame()">
        <Focus /> Enquadrar <DropdownMenuShortcut>Home</DropdownMenuShortcut>
      </DropdownMenuItem>
    </template>
    <template v-else>
      <DropdownMenuSeparator v-if="kind === 'placement' || kind === 'room' || kind === 'light'" />
      <DropdownMenuItem variant="destructive" data-testid="menu-remove" @select="kind === 'room' ? building.removeRoom() : house.removeSelected()">
        <Trash2 /> {{ kind === 'room' ? 'Excluir cômodo' : 'Remover' }} <DropdownMenuShortcut v-if="kind !== 'room'">Del</DropdownMenuShortcut>
      </DropdownMenuItem>
    </template>
  </EditorContextMenu>
</template>
