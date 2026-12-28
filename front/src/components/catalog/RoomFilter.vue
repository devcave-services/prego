<script setup lang="ts">
import type { RoomFilter } from '@/domain/modules'
import { LayoutGrid } from '@lucide/vue'
import { ToggleGroupItem, ToggleGroupRoot } from 'reka-ui'
import { computed } from 'vue'
import { useRoomTypesStore } from '@/stores'

/** One button per kind of room, plus "Todos": what the palette and the module list are filtered by. */
withDefaults(defineProps<{
  /** Icons over small labels, in the narrow side panel. */
  compact?: boolean
}>(), { compact: false })

const model = defineModel<RoomFilter>({ required: true })

const roomTypes = useRoomTypesStore()
const choices = computed(() => [{ value: 'all', label: 'Todos', icon: LayoutGrid }, ...roomTypes.options])

/** Clicking the active room again goes back to all of them. */
function onUpdate(value: unknown) {
  model.value = typeof value === 'string' && value ? value : 'all'
}
</script>

<template>
  <ToggleGroupRoot
    type="single"
    :model-value="model"
    aria-label="Tipo de cômodo"
    :class="compact ? 'grid grid-cols-4 gap-1' : 'flex flex-wrap gap-1.5'"
    data-testid="room-filter"
    @update:model-value="onUpdate"
  >
    <ToggleGroupItem
      v-for="choice in choices"
      :key="choice.value"
      :value="choice.value"
      :title="choice.label"
      class="text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-ring/50 aria-pressed:border-primary/40 aria-pressed:bg-selected aria-pressed:text-primary flex min-w-0 items-center justify-center rounded-md border border-transparent outline-none transition-colors focus-visible:ring-2"
      :class="compact ? 'flex-col gap-0.5 px-0.5 py-1 text-[10px] leading-[1.1]' : 'border-border gap-1.5 px-2.5 py-1.5 text-sm'"
      :data-testid="`room-${choice.value}`"
    >
      <component :is="choice.icon" class="size-4 shrink-0" />
      <span :class="compact ? 'flex min-h-[2.2em] items-center text-center' : 'whitespace-nowrap'">{{ choice.label }}</span>
    </ToggleGroupItem>
  </ToggleGroupRoot>
</template>
