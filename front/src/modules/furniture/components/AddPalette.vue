<script setup lang="ts">
import type { RoomFilter as Room } from '@/domain/modules'
import type { Shape } from '@/lib/shapes'
import type { BuiltModule, ModuleSection, Origin, PartTemplateEntry, PieceCategory } from '@/types'
import { Bookmark, Box, CornerDownRight, LayoutGrid, Plus, Search, Settings2, TriangleAlert } from '@lucide/vue'
import { useStorage } from '@vueuse/core'
import { computed, ref } from 'vue'
import InspectorSection from '@/components/editor/InspectorSection.vue'
import RoomFilter from '@/components/catalog/RoomFilter.vue'
import ShapeIcon from '@/components/ShapeIcon.vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useModuleShape } from '@/composables/useModuleShape'
import { usePieceShapes } from '@/composables/usePieceShapes'
import { suitsRoom } from '@/domain/modules'
import { formatDims, moduleSectionLabels, originLabels, pieceCategoryLabels } from '@/lib/format'
import { matches } from '@/lib/text'
import { useDesigner } from '@/modules/furniture/designer/Designer'
import { useFurnitureModulesStore, usePartTemplatesStore, useRoomTypesStore, useSettingsStore } from '@/stores'

/**
 * What can be added to the furniture, as drawings of each thing: loose pieces or
 * ready-made modules, shared or of the tenant's own, filtered by room and by
 * name. One click adds it.
 */
const props = defineProps<{ kind: 'pieces' | 'modules' }>()

interface Tile {
  key: string
  name: string
  description: string
  shape: Shape | null | undefined
  rooms: string[]
  origin: Origin
  /** Why it can't be added yet. */
  unavailable?: string | null
  add: () => void
}

interface Section {
  id: string
  title: string
  tiles: Tile[]
}

const designer = useDesigner()
const { catalog, palette: { host } } = designer
const pieces = usePartTemplatesStore()
const modules = useFurnitureModulesStore()
const roomTypes = useRoomTypesStore()
const settings = useSettingsStore()
const pieceShapes = usePieceShapes(() => pieces.items)
const shapeOfModule = useModuleShape()

const room = useStorage<Room>('designeron:palette-room', 'all')
const chosenRoom = computed(() => roomTypes.named(room.value))
// A room that was removed, or of another tenant...
if (!chosenRoom.value)
  room.value = 'all'
const query = ref('')

const sections = computed<Section[]>(() => (props.kind === 'pieces' ? pieceSections.value : moduleSections.value))

const pieceSections = computed<Section[]>(() => (Object.keys(pieceCategoryLabels) as PieceCategory[]).map(category => ({
  id: `pieces-${category}`,
  title: pieceCategoryLabels[category],
  tiles: pieces.items.filter(p => p.category === category).map(pieceTile),
})))

const moduleSections = computed<Section[]>(() => (Object.keys(moduleSectionLabels) as ModuleSection[]).map(section => ({
  id: `modules-${section}`,
  title: moduleSectionLabels[section],
  tiles: modules.items.filter(m => m.section === section && isOffered(m)).map(moduleTile),
})))

/** Only what suits the room and the search. */
const visible = computed(() => sections.value
  .map(section => ({ ...section, tiles: section.tiles.filter(t => suitsRoom(t.rooms, room.value) && matches(`${t.name} ${t.description}`, query.value)) }))
  .filter(section => section.tiles.length))

function pieceTile(piece: PartTemplateEntry): Tile {
  return {
    key: `piece-${piece.key}`,
    name: piece.name,
    description: piece.description ?? '',
    shape: pieceShapes.value.get(piece.id),
    rooms: piece.rooms,
    origin: piece.origin,
    add: () => designer.addPiece(piece),
  }
}

function moduleTile(module: BuiltModule): Tile {
  return {
    key: `module-${module.key}`,
    name: module.name,
    description: [module.description, formatDims(module.width_mm, module.height_mm, module.depth_mm)].filter(Boolean).join(' · '),
    shape: shapeOfModule(module),
    rooms: module.rooms,
    origin: module.origin,
    unavailable: module.unavailable,
    add: () => designer.addModule(module),
  }
}

/** Not the ones taken off the palette, the empty ones, nor the one being edited. */
function isOffered(module: BuiltModule): boolean {
  return module.parts.length > 0 && !settings.settings.hidden_modules.includes(module.key) && module.key !== designer.subject.moduleKey
}
</script>

<template>
  <div class="flex h-full min-h-0 flex-col" :data-testid="`palette-${kind}`">
    <div class="grid gap-2 border-b p-2">
      <RoomFilter v-model="room" compact />
      <div class="relative">
        <Search class="text-muted-foreground pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2" />
        <Input
          v-model="query"
          :placeholder="kind === 'pieces' ? 'Buscar peça…' : 'Buscar módulo…'"
          :aria-label="kind === 'pieces' ? 'Buscar peça' : 'Buscar módulo'"
          class="h-8 pl-7 text-[13px]"
          data-testid="palette-search"
        />
      </div>
      <p v-if="kind === 'pieces' && host.length" class="text-primary flex items-start gap-1.5 text-[11px] leading-snug" data-testid="palette-host">
        <CornerDownRight class="mt-px size-3 shrink-0" />
        Portas, gavetas e prateleiras vão para o conjunto selecionado ({{ host.length }} peças).
      </p>
    </div>

    <ScrollArea class="min-h-0 flex-1">
      <InspectorSection v-for="section in visible" :id="`palette-${section.id}`" :key="section.id" :title="section.title" :summary="String(section.tiles.length)">
        <div class="grid grid-cols-[repeat(auto-fill,minmax(4.25rem,1fr))] gap-1.5">
          <Tooltip v-for="tile in section.tiles" :key="tile.key">
            <TooltipTrigger as-child>
              <button
                type="button"
                class="bg-card hover:border-primary/60 hover:bg-selected focus-visible:ring-ring/50 relative flex min-w-0 flex-col items-center gap-1 rounded-lg border px-1 pt-1.5 pb-1 outline-none transition-colors focus-visible:ring-2 active:translate-y-px"
                :data-testid="`add-${tile.key}`"
                @click="tile.add()"
              >
                <ShapeIcon v-if="tile.shape" :shape="tile.shape" class="h-12 w-full" :class="{ 'opacity-40': tile.unavailable }" />
                <Box v-else class="text-muted-foreground my-3 size-6" />
                <span class="line-clamp-2 flex min-h-[2.3em] w-full items-center justify-center text-center text-[11px] leading-[1.15] wrap-break-word">{{ tile.name }}</span>
                <TriangleAlert v-if="tile.unavailable" class="absolute top-1 left-1 size-3 text-amber-500" aria-label="Falta material" />
                <Bookmark v-if="tile.origin !== 'shared'" class="fill-primary/30 text-primary absolute top-1 right-1 size-3" :aria-label="originLabels[tile.origin]" />
              </button>
            </TooltipTrigger>
            <TooltipContent side="right" class="block max-w-60">
              <span class="block font-medium">{{ tile.name }}</span>
              <span class="block opacity-80">{{ tile.unavailable ?? tile.description }}</span>
            </TooltipContent>
          </Tooltip>
        </div>
      </InspectorSection>

      <div v-if="!visible.length" class="text-muted-foreground grid justify-items-center gap-2 p-4 text-center text-xs">
        <p>Nada encontrado{{ chosenRoom ? ` em ${chosenRoom.name}` : '' }}.</p>
        <Button v-if="chosenRoom" size="xs" variant="outline" @click="room = 'all'">
          Procurar em todos os cômodos
        </Button>
      </div>

      <div v-if="kind === 'modules'" class="p-3">
        <Button size="sm" variant="outline" class="w-full" as-child>
          <RouterLink to="/modulos" data-testid="manage-modules">
            <LayoutGrid /> Gerenciar módulos
          </RouterLink>
        </Button>
        <p class="text-muted-foreground mt-2 text-[11px] leading-snug">
          Para criar um seu, selecione as peças e escolha <strong>Salvar como módulo</strong> no botão direito.
        </p>
      </div>
      <div v-else class="p-3">
        <div class="grid grid-cols-2 gap-1.5">
          <Button size="sm" variant="outline" data-testid="create-template" @click="catalog.newPiece()">
            <Plus /> Criar peça
          </Button>
          <Button size="sm" variant="outline" data-testid="manage-templates" @click="catalog.openManager()">
            <Settings2 /> Gerenciar
          </Button>
        </div>
        <p class="text-muted-foreground mt-2 text-[11px] leading-snug">
          Guarde as peças que você sempre usa, com medidas, material e dobradiça ou corrediça.
        </p>
      </div>
    </ScrollArea>
  </div>
</template>
