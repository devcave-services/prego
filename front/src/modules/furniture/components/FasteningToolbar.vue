<script setup lang="ts">
import type { FastenerChoice } from '@/modules/furniture/useFastenTool'
import type { PartFastenerKind } from '@/types'
import { X } from '@lucide/vue'
import { computed } from 'vue'
import IconToggleGroup from '@/components/editor/IconToggleGroup.vue'
import { Button } from '@/components/ui/button'
import { Standards } from '@/domain/standards'
import { formatDecimal } from '@/lib/format'
import { PART_FASTENER_OPTIONS } from '@/lib/options'

/** What the next click in the 3D view puts on a part, while the "Fixar" mode is on. */
const emit = defineEmits<{ close: [] }>()
const choice = defineModel<FastenerChoice>({ required: true })

const kind = computed<PartFastenerKind | null>({
  get: () => choice.value.kind,
  // A length typed for screws means nothing for dowels...
  set: value => value && (choice.value = { kind: value, diameter_mm: null, length_mm: null }),
})
const diameters = computed(() => Standards.current.hardware.diameters(choice.value.kind))

function setLength(event: Event) {
  const value = Number((event.target as HTMLInputElement).value)
  choice.value = { ...choice.value, length_mm: value >= 5 ? Math.min(400, value) : null }
}

function setDiameter(event: Event) {
  const value = Number((event.target as HTMLSelectElement).value)
  choice.value = { ...choice.value, diameter_mm: value || null }
}
</script>

<template>
  <div class="bg-card/95 flex max-w-full flex-wrap items-center justify-center gap-2 rounded-lg border p-1.5 shadow-lg backdrop-blur" data-testid="fasten-toolbar">
    <IconToggleGroup v-model="kind" :options="PART_FASTENER_OPTIONS" labels="below" label="Tipo de fixação" class="w-96" />
    <label v-if="diameters.length" class="text-muted-foreground grid gap-0.5 text-[10px]">
      Diâmetro
      <select :value="choice.diameter_mm ?? 0" class="bg-card text-foreground h-7 rounded-md border px-1.5 text-xs" data-testid="fasten-diameter" @change="setDiameter">
        <option :value="0">auto</option>
        <option v-for="d in diameters" :key="d" :value="d">{{ choice.kind === 'bolt' ? `M${d}` : `${formatDecimal(d)} mm` }}</option>
      </select>
    </label>
    <label class="text-muted-foreground grid gap-0.5 text-[10px]">
      Comprimento
      <input
        :value="choice.length_mm ?? ''"
        type="number"
        min="5"
        max="400"
        placeholder="auto"
        class="bg-card text-foreground h-7 w-20 rounded-md border px-1.5 text-xs tabular-nums"
        data-testid="fasten-length"
        @change="setLength"
      >
    </label>
    <Button size="icon-sm" variant="ghost" aria-label="Sair do modo Fixar" title="Sair (Esc)" @click="emit('close')">
      <X />
    </Button>
    <p class="text-muted-foreground w-full text-center text-[11px]">
      Clique na face de uma peça para prender; arraste uma fixação para mudar o lugar · Del exclui · Esc sai
    </p>
  </div>
</template>
