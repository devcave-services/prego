<script setup lang="ts">
import type { FurniturePart, HingeEdge, Material, PartCut } from '@/types'
import { ScissorsLineDashed } from '@lucide/vue'
import { computed } from 'vue'
import NumberField from '@/components/NumberField.vue'
import IconToggleGroup from '@/components/editor/IconToggleGroup.vue'
import { Button } from '@/components/ui/button'
import { featureAxis } from '@/domain/furniture'
import { MaterialSpec } from '@/domain/material'
import { AngledCuts } from '@/domain/production'
import { ownBox, steepestAngle } from '@/engine'
import { edgeAxis } from '@/engine/doors'
import { PART_FACE_OPTIONS } from '@/lib/options'
import { clamp } from '@/lib/numbers'
import { LIMITS } from '@/engine/rules'

/** The ends (and, on sheets, the edges) of the part that can be sawn at an angle. */
const props = defineProps<{
  part: FurniturePart
  material: Material | undefined
}>()

const emit = defineEmits<{
  update: [cuts: PartCut[]]
  /** Let what the ends point at say how they're cut. */
  trim: []
}>()

const isBar = computed(() => MaterialSpec.of(props.material).isBar)
const label = computed(() => new AngledCuts(props.part).label)

const ends = computed(() => {
  const length = featureAxis(props.part, 'longest')
  const thickness = featureAxis(props.part, 'shortest')

  return PART_FACE_OPTIONS
    .filter(({ value }) => {
      const { axis } = edgeAxis(value)
      return isBar.value ? axis === length : axis !== thickness
    })
    .sort((a, b) => Number(edgeAxis(b.value).axis === length) - Number(edgeAxis(a.value).axis === length))
    .map(option => ({
      ...option,
      title: `${edgeAxis(option.value).axis === length ? 'Ponta' : 'Borda'}: ${option.label.toLowerCase()}`,
      cut: props.part.cuts.find(c => c.end === option.value) ?? null,
      sides: PART_FACE_OPTIONS.filter(side => edgeAxis(side.value).axis !== edgeAxis(option.value).axis),
    }))
})

function put(end: HingeEdge, change: Partial<PartCut> | null) {
  const current = props.part.cuts.find(c => c.end === end)
  const others = props.part.cuts.filter(c => c.end !== end)
  if (!change) {
    emit('update', others)
    return
  }

  const next = { end, long_side: current?.long_side ?? usualLongSide(end), angle_deg: current?.angle_deg ?? 45, ...change }
  const limit = Math.floor(steepestAngle(ownBox(props.part), next) * 10) / 10
  emit('update', [...others, { ...next, angle_deg: clamp(next.angle_deg, LIMITS.cut_min_deg, Math.max(limit, LIMITS.cut_min_deg)) }])
}

/** The same side as the other end, as in a frame; else the wider way across the part. */
function usualLongSide(end: HingeEdge): HingeEdge {
  const { axis } = edgeAxis(end)
  const opposite = props.part.cuts.find(c => edgeAxis(c.end).axis === axis)
  if (opposite)
    return opposite.long_side

  const box = ownBox(props.part)
  const width = (side: HingeEdge) => box.max[edgeAxis(side).axis] - box.min[edgeAxis(side).axis]

  return PART_FACE_OPTIONS
    .map(o => o.value)
    .filter(side => edgeAxis(side).axis !== axis && edgeAxis(side).side === 1)
    .sort((a, b) => width(b) - width(a))[0]!
}
</script>

<template>
  <div class="grid gap-2" data-testid="part-cuts">
    <div v-for="end in ends" :key="end.value" class="grid gap-2 rounded-lg border px-2.5 py-2" :data-testid="`cut-${end.value}`">
      <div class="flex items-center gap-1.5">
        <component :is="end.icon" class="text-muted-foreground size-3.5 shrink-0" />
        <span class="min-w-0 flex-1 truncate text-xs">{{ end.title }}</span>
        <Button size="xs" :variant="end.cut ? 'ghost' : 'selected'" :aria-pressed="!end.cut" @click="put(end.value, null)">
          Reto
        </Button>
        <Button size="xs" :variant="end.cut?.angle_deg === 45 ? 'selected' : 'ghost'" :aria-pressed="end.cut?.angle_deg === 45" @click="put(end.value, { angle_deg: 45 })">
          45°
        </Button>
        <Button v-if="!end.cut || end.cut.angle_deg === 45" size="xs" variant="ghost" title="Outro ângulo" @click="put(end.value, { angle_deg: 30 })">
          Outro
        </Button>
      </div>
      <div v-if="end.cut" class="flex items-end gap-2">
        <NumberField
          class="w-24"
          :model-value="end.cut.angle_deg"
          label="Ângulo"
          suffix="°"
          :min="LIMITS.cut_min_deg"
          :max="LIMITS.cut_max_deg"
          :step="0.5"
          @update:model-value="value => put(end.value, { angle_deg: value })"
        />
        <div class="grid min-w-0 flex-1 gap-1.5">
          <span class="text-muted-foreground text-xs">Lado mais comprido</span>
          <IconToggleGroup
            :model-value="end.cut.long_side"
            :options="end.sides"
            label="Lado mais comprido"
            @update:model-value="value => value && put(end.value, { long_side: value as HingeEdge })"
          />
        </div>
      </div>
    </div>
    <p v-if="label" class="text-xs" data-testid="cuts-label">
      {{ label }}
    </p>
    <Button size="sm" variant="outline" data-testid="cuts-trim" @click="emit('trim')">
      <ScissorsLineDashed /> Ajustar pontas às vizinhas
    </Button>
    <p class="text-muted-foreground text-[11px] leading-snug">
      0° é o corte reto. As medidas da peça vão de ponta a ponta, pelo lado mais comprido. Para fechar um canto,
      selecione as duas peças e use <strong>Unir em 45°</strong>. Entre peças inclinadas, <strong>Ajustar pontas</strong>
      leva cada ponta até a peça para onde aponta e corta no ângulo dela.
    </p>
  </div>
</template>
