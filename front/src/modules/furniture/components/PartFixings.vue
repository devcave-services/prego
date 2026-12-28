<script setup lang="ts">
import type { ManualFixing } from '@/engine'
import type { FurniturePart, HingeEdge, PartFastener, PartFastenerKind } from '@/types'
import { CircleAlert, CircleCheck, MousePointerClick, Trash2, TriangleAlert } from '@lucide/vue'
import NumberField from '@/components/NumberField.vue'
import IconToggleGroup from '@/components/editor/IconToggleGroup.vue'
import PropertyField from '@/components/editor/PropertyField.vue'
import { Button } from '@/components/ui/button'
import { faceAxes, sizeOf } from '@/domain/furniture'
import { Standards } from '@/domain/standards'
import { PART_FACE_OPTIONS, PART_FASTENER_OPTIONS } from '@/lib/options'
import { FASTENER_COLORS } from '@/three/fasteners'

/** The fasteners the user put on this part; the selected one opens to be placed and sized exactly. */
const props = defineProps<{
  part: FurniturePart
  fixings: ManualFixing[]
  selected: string | null
}>()

const emit = defineEmits<{
  update: [fasteners: PartFastener[]]
  select: [uid: string | null]
  /** Go and click on the 3D view. */
  place: []
}>()

const FROM = ['Da esquerda (X)', 'De baixo (Y)', 'De trás (Z)'] as const
const TONES = {
  ok: { icon: CircleCheck, class: 'text-emerald-500' },
  warning: { icon: TriangleAlert, class: 'text-amber-500' },
  error: { icon: CircleAlert, class: 'text-destructive' },
}

const designed = (uid: string) => props.fixings.find(f => f.uid === uid)

function patch(fastener: PartFastener, change: Partial<PartFastener>) {
  emit('update', props.part.fasteners.map(f => (f.uid === fastener.uid ? { ...f, ...change } : f)))
}

function setPosition(fastener: PartFastener, field: 'u_mm' | 'v_mm', axis: 0 | 1 | 2, value: number | null) {
  patch(fastener, { [field]: Math.min(Math.max(value ?? 0, 0), sizeOf(props.part)[axis]) })
}

function setSize(fastener: PartFastener, field: 'diameter_mm' | 'length_mm', value: number | null) {
  const [min, max] = field === 'length_mm' ? [5, 400] : [1, 30]
  patch(fastener, { [field]: value === null ? null : Math.min(max, Math.max(min, value)) })
}

function setFace(fastener: PartFastener, face: HingeEdge) {
  const [u, v] = faceAxes(face)
  const size = sizeOf(props.part)
  // Another face has other measures: start from its middle...
  patch(fastener, { face, u_mm: size[u] / 2, v_mm: size[v] / 2 })
}
</script>

<template>
  <div class="grid gap-2" data-testid="part-fixings">
    <ul v-if="part.fasteners.length" class="divide-y rounded-lg border">
      <li v-for="f in part.fasteners" :key="f.uid" class="grid" data-testid="part-fixing">
        <div class="flex items-center gap-1 pr-1" :class="f.uid === selected ? 'bg-accent' : ''">
          <button
            type="button"
            class="flex min-w-0 flex-1 items-center gap-2 px-2.5 py-1.5 text-left text-[13px]"
            :aria-expanded="f.uid === selected"
            @click="emit('select', f.uid === selected ? null : f.uid)"
          >
            <span class="size-2 shrink-0 rounded-full" :style="{ background: FASTENER_COLORS[f.kind] }" />
            <span class="min-w-0 flex-1 truncate">{{ designed(f.uid)?.spec }}</span>
            <component :is="TONES[designed(f.uid)?.level ?? 'ok'].icon" class="size-3.5 shrink-0" :class="TONES[designed(f.uid)?.level ?? 'ok'].class" />
          </button>
          <Button size="icon-xs" variant="ghost" aria-label="Excluir fixação" title="Excluir fixação" @click="emit('update', part.fasteners.filter(o => o.uid !== f.uid))">
            <Trash2 />
          </Button>
        </div>

        <div v-if="f.uid === selected" class="grid gap-3 border-t px-2.5 py-2.5">
          <ul class="text-muted-foreground grid gap-0.5 text-xs" data-testid="fixing-notes">
            <li v-for="note in designed(f.uid)?.notes" :key="note">
              {{ note }}
            </li>
          </ul>
          <IconToggleGroup
            :model-value="f.kind"
            :options="PART_FASTENER_OPTIONS"
            labels="below"
            label="Tipo de fixação"
            @update:model-value="value => value && patch(f, { kind: value as PartFastenerKind, diameter_mm: null, length_mm: null })"
          />
          <PropertyField label="Entra pela face">
            <IconToggleGroup
              :model-value="f.face"
              :options="PART_FACE_OPTIONS"
              label="Face por onde entra"
              @update:model-value="value => value && setFace(f, value as HingeEdge)"
            />
          </PropertyField>
          <div class="grid grid-cols-2 gap-2">
            <NumberField
              v-for="(axis, i) in faceAxes(f.face)"
              :key="axis"
              :model-value="i ? f.v_mm : f.u_mm"
              :label="FROM[axis]"
              suffix="mm"
              :min="0"
              :max="sizeOf(part)[axis]"
              :data-testid="i ? 'fixing-v' : 'fixing-u'"
              @update:model-value="value => setPosition(f, i ? 'v_mm' : 'u_mm', axis, value)"
            />
            <NumberField
              v-if="Standards.current.hardware.diameters(f.kind).length"
              :model-value="f.diameter_mm"
              label="Diâmetro"
              suffix="mm"
              nullable
              :step="0.1"
              :placeholder="`auto (${designed(f.uid)?.diameter_mm.toLocaleString('pt-BR') ?? ''})`"
              @update:model-value="value => setSize(f, 'diameter_mm', value)"
            />
            <NumberField
              :model-value="f.length_mm"
              label="Comprimento"
              suffix="mm"
              nullable
              :placeholder="`auto (${designed(f.uid)?.length_mm ?? ''})`"
              data-testid="fixing-length"
              @update:model-value="value => setSize(f, 'length_mm', value)"
            />
          </div>
        </div>
      </li>
    </ul>
    <Button size="sm" variant="outline" data-testid="place-fixing" @click="emit('place')">
      <MousePointerClick /> Pôr fixação no 3D
    </Button>
    <p class="text-muted-foreground text-[11px] leading-snug">
      Escolha o ponto exato do parafuso, rebite, prego, cavilha ou solda. Entre duas peças, a fixação manual
      substitui a automática e acompanha a peça quando ela se move.
    </p>
  </div>
</template>
