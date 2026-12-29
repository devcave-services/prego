<script setup lang="ts">
import type { HouseLight } from '@/types'
import { CopyPlus, Lightbulb, Move3d, Ruler, Trash2 } from '@lucide/vue'
import { computed } from 'vue'
import NumberField from '@/components/NumberField.vue'
import IconToggleGroup from '@/components/editor/IconToggleGroup.vue'
import InspectorSection from '@/components/editor/InspectorSection.vue'
import PropertyField from '@/components/editor/PropertyField.vue'
import { Button } from '@/components/ui/button'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { isFlush } from '@/domain/house'
import { formatNumber } from '@/lib/format'
import { LIGHT_KIND_OPTIONS, LIGHT_TONE_OPTIONS, optionOf } from '@/lib/options'
import { useHouseSession } from '@/modules/house/editor/HouseSession'
import { LIMITS } from '@/engine/rules'

/** The selected lamp: what it is, how much light it gives and of what colour, and where it hangs. */
const props = defineProps<{ light: HouseLight }>()

const { doc, plan, lights } = useHouseSession()
const update = (patch: Partial<Omit<HouseLight, 'uid'>>) => doc.value.updateLight(props.light.uid, patch)
const room = computed(() => plan.value.roomAt({ x: props.light.x_mm, z: props.light.z_mm }))

/** Sold by watts, measured in lumens: an LED gives about 90 lm per watt. */
const LM_PER_WATT = 90
const option = computed(() => optionOf(LIGHT_KIND_OPTIONS, props.light.kind)!)
const tone = computed(() => LIGHT_TONE_OPTIONS.find(o => Number(o.value) === props.light.kelvin)?.value ?? null)
</script>

<template>
  <div>
    <div class="flex items-start gap-2 border-b px-3 py-3">
      <component :is="option.icon" class="text-muted-foreground mt-1 size-4 shrink-0" />
      <div class="min-w-0 flex-1">
        <h3 class="font-medium" data-testid="light-title">
          {{ option.label }}
        </h3>
        <p class="text-muted-foreground truncate text-xs">
          {{ room?.name ?? 'Fora dos cômodos' }}
        </p>
      </div>
      <Switch :model-value="light.on" aria-label="Acesa" title="Acesa" class="mt-1.5" data-testid="light-on" @update:model-value="value => update({ on: value })" />
      <Button size="icon-sm" variant="ghost" aria-label="Clonar luminária" title="Clonar (Ctrl+D)" @click="lights.duplicate()">
        <CopyPlus />
      </Button>
      <Button size="icon-sm" variant="ghost" class="text-destructive hover:text-destructive" aria-label="Remover luminária" title="Remover (Del)" data-testid="light-remove" @click="doc.removeLight(light.uid)">
        <Trash2 />
      </Button>
    </div>

    <div class="border-b px-3 py-3">
      <IconToggleGroup :model-value="light.kind" :options="LIGHT_KIND_OPTIONS" labels="below" label="Tipo de luminária" data-testid="light-kind" @update:model-value="value => value && lights.changeKind(value)" />
    </div>

    <InspectorSection id="light-power" title="Luz" :icon="Lightbulb" :summary="`${formatNumber(light.lumens)} lm`">
      <PropertyField label="Intensidade" :hint="`Como um LED de ~${formatNumber(light.lumens / LM_PER_WATT)} W.`">
        <div class="flex items-center gap-3">
          <Slider class="flex-1" :model-value="[Math.min(light.lumens, 4000)]" :min="100" :max="4000" :step="100" aria-label="Intensidade" @update:model-value="value => update({ lumens: value?.[0] ?? light.lumens })" />
          <NumberField class="w-28" :model-value="light.lumens" suffix="lm" :step="100" :min="LIMITS.light_min_lumens" :max="LIMITS.light_max_lumens" data-testid="light-lumens" @update:model-value="value => update({ lumens: value })" />
        </div>
      </PropertyField>
      <PropertyField label="Tom da luz">
        <IconToggleGroup :model-value="tone" :options="LIGHT_TONE_OPTIONS" labels label="Tom da luz" data-testid="light-tone" @update:model-value="value => value && update({ kelvin: Number(value) })" />
      </PropertyField>
      <NumberField :model-value="light.kelvin" label="Temperatura de cor" suffix="K" :step="100" :min="LIMITS.light_min_kelvin" :max="LIMITS.light_max_kelvin" data-testid="light-kelvin" @update:model-value="value => update({ kelvin: value })" />
    </InspectorSection>

    <InspectorSection id="light-position" title="Posição" :icon="Move3d" :summary="`${formatNumber(light.height_mm)} mm do chão`">
      <div class="grid grid-cols-2 gap-2">
        <NumberField :model-value="light.x_mm" label="Posição X" suffix="mm" :step="50" @update:model-value="value => update({ x_mm: value })" />
        <NumberField :model-value="light.z_mm" label="Posição Z" suffix="mm" :step="50" @update:model-value="value => update({ z_mm: value })" />
        <NumberField :model-value="light.height_mm" label="Altura" suffix="mm" :step="50" :min="0" :max="LIMITS.light_max_height_mm" data-testid="light-height" @update:model-value="value => update({ height_mm: value })" />
        <NumberField v-if="light.kind === 'wall' || light.kind === 'strip'" :model-value="light.rotation_deg" label="Giro" suffix="°" :step="15" :min="-180" :max="180" @update:model-value="value => update({ rotation_deg: value })" />
      </div>
      <p v-if="room && isFlush(light.kind)" class="text-muted-foreground text-[11px] leading-snug">
        Rente ao teto, que fica a {{ formatNumber(room.height_mm) }} mm. Acompanha o pé-direito quando ele muda.
      </p>
    </InspectorSection>

    <InspectorSection v-if="light.kind === 'strip'" id="light-length" title="Medidas" :icon="Ruler" :summary="`${formatNumber(light.length_mm)} mm`">
      <NumberField :model-value="light.length_mm" label="Comprimento da fita" suffix="mm" :step="50" :min="LIMITS.light_min_length_mm" :max="LIMITS.light_max_length_mm" data-testid="light-length" @update:model-value="value => update({ length_mm: value })" />
    </InspectorSection>
  </div>
</template>
