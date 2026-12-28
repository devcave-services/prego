<script setup lang="ts">
import type { FasteningSettings } from '@/types'
import { RotateCcw } from '@lucide/vue'
import NumberField from '@/components/NumberField.vue'
import IconToggleGroup from '@/components/editor/IconToggleGroup.vue'
import PropertyField from '@/components/editor/PropertyField.vue'
import { Button } from '@/components/ui/button'
import { METAL_METHOD_OPTIONS, optionOf, WOOD_METHOD_OPTIONS } from '@/lib/options'

/** How this furniture is joined by default: the method for wood and for metal, and the fastener spacing. */
defineProps<{
  /** Joints the user set by hand, which these defaults don't change. */
  overridden: number
}>()

const emit = defineEmits<{ clearOverrides: [] }>()

const fastening = defineModel<FasteningSettings>({ required: true })

function set<K extends keyof FasteningSettings>(field: K, value: FasteningSettings[K]) {
  fastening.value = { ...fastening.value, [field]: value }
}

/** What the API accepts for each spacing (mm). */
const SPACING_LIMITS = {
  screw_spacing_mm: [50, 1000],
  edge_distance_mm: [10, 200],
  nail_spacing_mm: [30, 500],
} as const

function setSpacing(field: keyof typeof SPACING_LIMITS, value: number | null) {
  const [min, max] = SPACING_LIMITS[field]
  set(field, Math.min(max, Math.max(min, Math.round(value ?? min))))
}
</script>

<template>
  <PropertyField label="Madeira com madeira" :hint="optionOf(WOOD_METHOD_OPTIONS, fastening.wood_method)?.hint">
    <IconToggleGroup
      :model-value="fastening.wood_method"
      :options="WOOD_METHOD_OPTIONS"
      labels
      label="Fixação de madeira"
      data-testid="wood-method"
      @update:model-value="value => value && set('wood_method', value)"
    />
  </PropertyField>
  <PropertyField label="Metal com metal" :hint="optionOf(METAL_METHOD_OPTIONS, fastening.metal_method)?.hint">
    <IconToggleGroup
      :model-value="fastening.metal_method"
      :options="METAL_METHOD_OPTIONS"
      labels
      label="Fixação de metal"
      data-testid="metal-method"
      @update:model-value="value => value && set('metal_method', value)"
    />
  </PropertyField>
  <div class="grid grid-cols-3 gap-2">
    <NumberField
      :model-value="fastening.screw_spacing_mm"
      label="Entre parafusos"
      suffix="mm"
      :min="SPACING_LIMITS.screw_spacing_mm[0]"
      :max="SPACING_LIMITS.screw_spacing_mm[1]"
      data-testid="screw-spacing"
      @update:model-value="value => setSpacing('screw_spacing_mm', value)"
    />
    <NumberField
      :model-value="fastening.edge_distance_mm"
      label="Das pontas"
      suffix="mm"
      :min="SPACING_LIMITS.edge_distance_mm[0]"
      :max="SPACING_LIMITS.edge_distance_mm[1]"
      @update:model-value="value => setSpacing('edge_distance_mm', value)"
    />
    <NumberField
      :model-value="fastening.nail_spacing_mm"
      label="Entre pregos"
      suffix="mm"
      :min="SPACING_LIMITS.nail_spacing_mm[0]"
      :max="SPACING_LIMITS.nail_spacing_mm[1]"
      @update:model-value="value => setSpacing('nail_spacing_mm', value)"
    />
  </div>
  <p class="text-muted-foreground text-[11px] leading-snug">
    Vale para todas as ligações automáticas. Para mudar uma só (método, quantidade, medida), use o ícone de ajuste
    na lista de ligações.
  </p>
  <div v-if="overridden" class="bg-muted/50 flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-xs">
    <span>{{ overridden }} {{ overridden === 1 ? 'ligação personalizada' : 'ligações personalizadas' }}</span>
    <Button size="xs" variant="ghost" @click="emit('clearOverrides')">
      <RotateCcw /> Restaurar todas
    </Button>
  </div>
</template>
