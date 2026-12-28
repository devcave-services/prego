<script setup lang="ts">
import type { FurniturePart, Material, PartRole, SceneObject } from '@/types'
import { Archive, Box, ChevronDown, CircleAlert, Copy, DoorOpen, Plus, Trash2, TriangleAlert } from '@lucide/vue'
import { computed, ref } from 'vue'
import ColorSwatch from '@/components/ColorSwatch.vue'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { formatMm, partRoleLabels } from '@/lib/format'

/** The parts of the furniture by role, and the 3D models that decorate it. */
const props = defineProps<{
  parts: FurniturePart[]
  materials: Map<number, Material>
  selectedUids: string[]
  levels: Map<string, 'warning' | 'error'>
  /** Parts that open (doors, drawers), marked in the list. */
  moving: Map<string, 'hinge' | 'slide'>
  /** Imported 3D models on the furniture. */
  objects: SceneObject[]
  selectedObjectUid: string | null
}>()

const emit = defineEmits<{
  /** `add` with Ctrl or Shift held: toggles the part in the selection. */
  select: [uid: string, add: boolean]
  /** Right click on a part. */
  menu: [uid: string, x: number, y: number]
  addModel: []
  selectObject: [uid: string]
  objectMenu: [uid: string, x: number, y: number]
  duplicate: []
  remove: []
}>()

const order: PartRole[] = ['structure', 'shelf', 'adjustable_shelf', 'back', 'door', 'drawer_front', 'drawer']
const collapsed = ref(new Set<PartRole>())

const groups = computed(() => order
  .map(role => ({ role, parts: props.parts.filter(p => p.role === role) }))
  .filter(g => g.parts.length))

function toggle(role: PartRole) {
  const next = new Set(collapsed.value)
  if (!next.delete(role))
    next.add(role)
  collapsed.value = next
}
</script>

<template>
  <div class="flex h-full min-h-0 flex-col">
    <div class="flex items-center justify-between gap-2 border-b px-3 py-2">
      <div>
        <h2 class="text-sm font-semibold">
          Peças
        </h2>
        <p class="text-muted-foreground text-xs">
          {{ parts.length }} {{ parts.length === 1 ? 'peça' : 'peças' }}<template v-if="selectedUids.length > 1">, {{ selectedUids.length }} selecionadas</template>
        </p>
      </div>
      <div class="flex gap-0.5">
        <Button variant="ghost" size="icon-sm" title="Duplicar (Ctrl+D)" aria-label="Duplicar peça" :disabled="!selectedUids.length" @click="emit('duplicate')">
          <Copy />
        </Button>
        <Button variant="ghost" size="icon-sm" title="Excluir (Delete)" aria-label="Excluir peça" :disabled="!selectedUids.length" @click="emit('remove')">
          <Trash2 />
        </Button>
      </div>
    </div>

    <ScrollArea class="min-h-0 flex-1">
      <div class="p-2">
        <section v-for="group in groups" :key="group.role" class="mb-1">
          <button
            type="button"
            class="text-muted-foreground hover:text-foreground flex w-full items-center gap-1 px-1.5 py-1 text-[11px] font-medium"
            @click="toggle(group.role)"
          >
            <ChevronDown class="size-3 transition-transform" :class="{ '-rotate-90': collapsed.has(group.role) }" />
            {{ partRoleLabels[group.role] }}
            <span class="ml-auto tabular-nums">{{ group.parts.length }}</span>
          </button>
          <ul v-if="!collapsed.has(group.role)" class="space-y-px">
            <li v-for="part in group.parts" :key="part.uid">
              <button
                type="button"
                class="hover:bg-muted flex w-full items-center gap-2 rounded-md px-2 py-1 text-left"
                :class="{ 'bg-selected ring-primary/30 ring-1': selectedUids.includes(part.uid) }"
                :aria-pressed="selectedUids.includes(part.uid)"
                @click="event => emit('select', part.uid, event.ctrlKey || event.metaKey || event.shiftKey)"
                @contextmenu.prevent="event => emit('menu', part.uid, event.clientX, event.clientY)"
              >
                <ColorSwatch :color="materials.get(part.material_id)?.color ?? '#a1a1aa'" :texture="materials.get(part.material_id)?.texture" />
                <span class="min-w-0 flex-1">
                  <span class="block truncate text-[13px]">{{ part.name }}</span>
                  <span class="text-muted-foreground block text-[11px] tabular-nums">
                    {{ formatMm(part.width_mm) }} × {{ formatMm(part.height_mm) }} × {{ formatMm(part.depth_mm) }}
                  </span>
                  <span v-if="part.module" class="text-muted-foreground block truncate text-[11px]">
                    {{ part.module.name }}
                  </span>
                </span>
                <DoorOpen v-if="moving.get(part.uid) === 'hinge'" class="text-muted-foreground size-3.5 shrink-0" aria-label="Abre com dobradiça" />
                <Archive v-else-if="moving.get(part.uid) === 'slide'" class="text-muted-foreground size-3.5 shrink-0" aria-label="Corre em corrediça" />
                <CircleAlert v-if="levels.get(part.uid) === 'error'" class="text-destructive size-4 shrink-0" />
                <TriangleAlert v-else-if="levels.get(part.uid) === 'warning'" class="size-4 shrink-0 text-amber-500" />
              </button>
            </li>
          </ul>
        </section>
        <section class="mb-1">
          <div class="text-muted-foreground flex items-center gap-1 px-1.5 py-1 text-[11px] font-medium">
            <Box class="size-3" /> Decoração
            <Button variant="ghost" size="xs" class="ml-auto normal-case" title="Plantas, vasos, TV… só para ilustrar" data-testid="add-model" @click="emit('addModel')">
              <Plus /> Modelo 3D
            </Button>
          </div>
          <ul class="space-y-px">
            <li v-for="object in objects" :key="object.uid">
              <button
                type="button"
                class="hover:bg-muted block w-full truncate rounded-md px-2 py-1 text-left text-[13px]"
                :class="{ 'bg-selected ring-primary/30 ring-1': object.uid === selectedObjectUid }"
                :aria-pressed="object.uid === selectedObjectUid"
                data-testid="furniture-object"
                @click="emit('selectObject', object.uid)"
                @contextmenu.prevent="event => emit('objectMenu', object.uid, event.clientX, event.clientY)"
              >
                {{ object.name }}
              </button>
            </li>
          </ul>
        </section>
        <p v-if="!parts.length" class="text-muted-foreground p-4 text-center text-xs">
          Nenhuma peça ainda. Escolha uma na aba Peças, ou comece por um módulo pronto.
        </p>
      </div>
    </ScrollArea>
  </div>
</template>
