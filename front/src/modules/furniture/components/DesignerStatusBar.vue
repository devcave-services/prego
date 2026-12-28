<script setup lang="ts">
import { formatNumber, mountingLabels } from '@/lib/format'
import { useDesigner } from '@/modules/furniture/designer/Designer'

/** The line at the bottom of the designer: totals, what is selected and the shortcuts. */
const { draft, analysis: { bounds, report }, selection } = useDesigner()
const { part, object } = selection
const { uids } = selection.parts
</script>

<template>
  <footer class="text-muted-foreground -mt-1 flex h-7 shrink-0 items-center gap-4 overflow-hidden px-3 text-[11px] whitespace-nowrap tabular-nums">
    <span>{{ draft.parts.length }} peças</span>
    <span>{{ formatNumber(bounds.width_mm) }} × {{ formatNumber(bounds.height_mm) }} × {{ formatNumber(bounds.depth_mm) }} mm</span>
    <span>~{{ formatNumber(report.stats.weight_kg, 1) }} kg</span>
    <span>{{ formatNumber(report.stats.fasteners) }} ferragens</span>
    <span>{{ mountingLabels[draft.mounting] }}</span>
    <span v-if="part" class="text-foreground truncate">Selecionada: {{ part.name }}<template v-if="part.module"> · {{ part.module.name }}</template></span>
    <span v-else-if="object" class="text-foreground truncate">Selecionado: {{ object.name }}</span>
    <span v-else-if="uids.length" class="text-foreground">{{ uids.length }} peças selecionadas</span>
    <span class="ml-auto hidden 2xl:inline">
      1–4 vistas · G mover · E girar · S esticar · P fixar · R 90° · T testar · Ctrl+clique várias · Ctrl+C/V copiar e colar · Ctrl+D clonar · [ ] painéis · Ctrl+Z desfazer · Ctrl+S salvar
    </span>
  </footer>
</template>
