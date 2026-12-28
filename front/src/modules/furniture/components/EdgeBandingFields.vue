<script setup lang="ts">
import type { FurniturePart, HingeEdge, Material } from '@/types'
import { computed } from 'vue'
import { Button } from '@/components/ui/button'
import { EdgeBanding } from '@/domain/production'
import { formatDims, formatNumber } from '@/lib/format'
import { HINGE_EDGE_OPTIONS } from '@/lib/options'

/** Which edges of a part get tape, and the size it has to be cut to because of it. */
const props = defineProps<{
  part: FurniturePart
  material: Material | undefined
}>()

const emit = defineEmits<{ update: [edges: HingeEdge[]] }>()

const banding = computed(() => new EdgeBanding(props.part, props.material))
const options = computed(() => {
  const available = EdgeBanding.edgesOf(props.part)
  return HINGE_EDGE_OPTIONS.filter(o => available.includes(o.value)).map(o => ({ ...o, on: banding.value.edges.includes(o.value) }))
})
const suggested = computed(() => EdgeBanding.suggested(props.part, props.material))

function toggle(edge: HingeEdge) {
  const { edges } = banding.value
  emit('update', edges.includes(edge) ? edges.filter(e => e !== edge) : [...edges, edge])
}
</script>

<template>
  <p v-if="!material?.edge_band_mm" class="text-muted-foreground text-xs">
    "{{ material?.name ?? 'Este material' }}" não tem fita cadastrada. Informe a espessura da fita no cadastro do material para usá-la aqui.
  </p>
  <template v-else>
    <div class="grid grid-cols-4 gap-1" role="group" aria-label="Bordas com fita">
      <button
        v-for="option in options"
        :key="option.value"
        type="button"
        class="text-muted-foreground hover:text-foreground aria-pressed:border-primary aria-pressed:bg-selected aria-pressed:text-foreground flex flex-col items-center gap-0.5 rounded-md border px-1 py-1.5 text-[10px]"
        :aria-pressed="option.on"
        :data-testid="`band-${option.value}`"
        @click="toggle(option.value)"
      >
        <component :is="option.icon" class="size-4" />
        {{ option.label.replace(' (tampa)', '') }}
      </button>
    </div>
    <div class="flex gap-1">
      <Button size="xs" variant="outline" :disabled="!suggested.length" @click="emit('update', suggested)">
        Sugerida
      </Button>
      <Button size="xs" variant="outline" @click="emit('update', options.map(o => o.value))">
        Todas
      </Button>
      <Button size="xs" variant="outline" :disabled="!banding.edges.length" @click="emit('update', [])">
        Nenhuma
      </Button>
    </div>
    <p v-if="banding.edges.length" class="text-muted-foreground text-[11px] leading-snug" data-testid="band-cut">
      Fita de {{ formatNumber(banding.thickness, 2) }} mm. A medida da peça já inclui a fita, então o corte sai menor:
      <span class="text-foreground tabular-nums">{{ formatDims(banding.cut.length, banding.cut.width, banding.cut.thickness) }}</span>.
    </p>
  </template>
</template>
