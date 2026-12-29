<script setup lang="ts">
import { formatNumber, mountingLabels } from '@/lib/format'
import { useDesigner } from '@/modules/furniture/designer/Designer'

/** The line at the bottom of the designer: totals and what is selected. */
const { draft, analysis: { bounds, report }, selection } = useDesigner()
const { part, object } = selection
const { uids } = selection.parts
</script>

<template>
  <span>{{ draft.parts.length }} peças</span>
  <span>{{ formatNumber(bounds.width_mm) }} × {{ formatNumber(bounds.height_mm) }} × {{ formatNumber(bounds.depth_mm) }} mm</span>
  <span>~{{ formatNumber(report.stats.weight_kg, 1) }} kg</span>
  <span>{{ formatNumber(report.stats.fasteners) }} ferragens</span>
  <span>{{ mountingLabels[draft.mounting] }}</span>
  <span v-if="part" class="text-foreground truncate">Selecionada: {{ part.name }}<template v-if="part.module"> · {{ part.module.name }}</template></span>
  <span v-else-if="object" class="text-foreground truncate">Selecionado: {{ object.name }}</span>
  <span v-else-if="uids.length" class="text-foreground">{{ uids.length }} peças selecionadas</span>
</template>
