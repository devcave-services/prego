<script setup lang="ts">
import type { Room } from '@/types'
import { AppWindow, DoorOpen, PencilRuler, Plus } from '@lucide/vue'
import { computed, ref } from 'vue'
import ColorSwatch from '@/components/ColorSwatch.vue'
import RoomFormDialog from '@/modules/house/components/RoomFormDialog.vue'
import { Button } from '@/components/ui/button'
import { formatNumber } from '@/lib/format'

const props = defineProps<{
  rooms: Room[]
  selectedUid: string | null
}>()

const emit = defineEmits<{
  create: [room: Omit<Room, 'uid'>]
  select: [uid: string]
  /** Draw rooms on the plan instead of typing their sizes. */
  draw: []
}>()

const formOpen = ref(false)
const suggestedX = computed(() => Math.max(0, ...props.rooms.map(r => r.x_mm + r.width_mm)))
</script>

<template>
  <div class="grid gap-1 p-2">
    <div class="flex items-center justify-between px-1 pb-1">
      <p class="text-muted-foreground text-xs whitespace-nowrap">
        {{ rooms.length }} cômodos
      </p>
      <div class="flex gap-1">
        <Button size="xs" variant="outline" title="Criar digitando as medidas" data-testid="add-room" @click="formOpen = true">
          <Plus /> Medidas
        </Button>
        <Button size="xs" title="Desenhar na planta (C)" data-testid="draw-room" @click="emit('draw')">
          <PencilRuler /> Desenhar
        </Button>
      </div>
    </div>
    <button
      v-for="room in rooms"
      :key="room.uid"
      type="button"
      class="hover:bg-muted flex items-center gap-2 rounded-md px-2 py-1.5 text-left"
      :class="{ 'bg-selected ring-primary/30 ring-1': room.uid === selectedUid }"
      :data-testid="`room-${room.uid}`"
      @click="emit('select', room.uid)"
    >
      <ColorSwatch :color="room.floor_color" :texture="{ preset: room.floor_texture, image: null }" />
      <span class="min-w-0 flex-1">
        <span class="block truncate text-sm">{{ room.name }}</span>
        <span class="text-muted-foreground block text-xs tabular-nums">
          {{ formatNumber(room.width_mm / 1000, 2) }} × {{ formatNumber(room.depth_mm / 1000, 2) }} m ·
          {{ formatNumber((room.width_mm * room.depth_mm) / 1_000_000, 1) }} m²
        </span>
      </span>
      <span class="text-muted-foreground flex shrink-0 items-center gap-1.5 text-[11px] tabular-nums">
        <span v-if="room.openings.some(o => o.kind !== 'window')" class="flex items-center gap-0.5" title="Portas e vãos">
          <DoorOpen class="size-3.5" /> {{ room.openings.filter(o => o.kind !== 'window').length }}
        </span>
        <span v-if="room.openings.some(o => o.kind === 'window')" class="flex items-center gap-0.5" title="Janelas">
          <AppWindow class="size-3.5" /> {{ room.openings.filter(o => o.kind === 'window').length }}
        </span>
      </span>
    </button>
    <p v-if="!rooms.length" class="text-muted-foreground p-3 text-center text-xs">
      Comece desenhando os cômodos na planta.
    </p>
    <RoomFormDialog v-model:open="formOpen" :suggested-x="suggestedX" @save="room => emit('create', room)" />
  </div>
</template>
