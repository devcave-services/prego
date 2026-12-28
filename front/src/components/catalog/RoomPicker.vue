<script setup lang="ts">
import { useRoomTypesStore } from '@/stores'

/** The kinds of room a module or a piece is offered in; none means all of them. */
const rooms = defineModel<string[]>({ required: true })

const roomTypes = useRoomTypesStore()

function toggle(room: string) {
  rooms.value = rooms.value.includes(room) ? rooms.value.filter(r => r !== room) : [...rooms.value, room]
}
</script>

<template>
  <div class="grid gap-1.5">
    <div class="flex flex-wrap gap-1.5" role="group" aria-label="Cômodos">
      <button
        v-for="room in roomTypes.options"
        :key="room.value"
        type="button"
        :aria-pressed="rooms.includes(room.value)"
        class="text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-ring/50 aria-pressed:border-primary/40 aria-pressed:bg-selected aria-pressed:text-primary flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs outline-none transition-colors focus-visible:ring-2"
        :data-testid="`pick-room-${room.value}`"
        @click="toggle(room.value)"
      >
        <component :is="room.icon" class="size-3.5" /> {{ room.label }}
      </button>
    </div>
    <p class="text-muted-foreground text-xs">
      {{ rooms.length ? 'Aparece no designer ao filtrar por estes cômodos.' : 'Sem nenhum marcado, aparece em todos.' }}
    </p>
  </div>
</template>
