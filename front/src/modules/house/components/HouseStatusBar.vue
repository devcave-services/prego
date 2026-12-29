<script setup lang="ts">
import { formatNumber } from '@/lib/format'
import { useHouseSession } from '@/modules/house/editor/HouseSession'

/** The line at the bottom of the house editor: totals and what is selected. */
const { draft, report: { totals }, selection: { label } } = useHouseSession()
</script>

<template>
  <span>{{ draft.rooms.length }} cômodos · {{ formatNumber(totals.area, 1) }} m²</span>
  <span>{{ draft.placements.length }} móveis</span>
  <span>{{ totals.doors }} portas e vãos · {{ totals.windows }} janelas</span>
  <span>{{ draft.lights.length }} luminárias</span>
  <span v-if="label" class="text-foreground truncate">Selecionado: {{ label }}</span>
</template>
