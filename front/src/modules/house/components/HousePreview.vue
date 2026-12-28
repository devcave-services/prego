<script setup lang="ts">
import type { Room } from '@/types'
import { computed } from 'vue'
import { presetOf } from '@/domain/material'

/** A small floor plan of a house: its rooms from above, each in the colour of its floor. */
const props = defineProps<{ rooms: Room[] }>()

/** Around the plan, and the thickness of its lines, as a share of its longest side. */
const MARGIN = 0.04
const WALL = 0.018

const plan = computed(() => {
  const left = Math.min(...props.rooms.map(r => r.x_mm))
  const top = Math.min(...props.rooms.map(r => r.z_mm))
  const width = Math.max(...props.rooms.map(r => r.x_mm + r.width_mm)) - left
  const depth = Math.max(...props.rooms.map(r => r.z_mm + r.depth_mm)) - top
  const side = Math.max(width, depth)
  const margin = side * MARGIN

  return {
    viewBox: [left - margin, top - margin, width + margin * 2, depth + margin * 2].join(' '),
    wall: side * WALL,
    corner: side * WALL,
  }
})

function floor(room: Room): string {
  return presetOf(room.floor_texture)?.color ?? room.floor_color
}
</script>

<template>
  <svg v-if="rooms.length" :viewBox="plan.viewBox" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <rect
      v-for="room in rooms"
      :key="room.uid"
      :x="room.x_mm"
      :y="room.z_mm"
      :width="room.width_mm"
      :height="room.depth_mm"
      :rx="plan.corner"
      :fill="floor(room)"
      :stroke-width="plan.wall"
      class="stroke-foreground"
      stroke-linejoin="round"
    />
  </svg>
</template>
