<script setup lang="ts">
import type { PartAxis } from '@/domain/furniture'
import type { FurniturePart, Material, PartRole } from '@/types'
import { Copy, Layers, Move3d, PackagePlus, RotateCw, Ruler, Shapes, Trash2, TriangleRight } from '@lucide/vue'
import { computed, ref } from 'vue'
import NumberField from '@/components/NumberField.vue'
import IconToggleGroup from '@/components/editor/IconToggleGroup.vue'
import InspectorSection from '@/components/editor/InspectorSection.vue'
import { Button } from '@/components/ui/button'
import { groupBox, sizeOf, stretchableAxes } from '@/domain/furniture'
import { MaterialSpec } from '@/domain/material'
import { formatDims } from '@/lib/format'
import { PART_ROLE_OPTIONS } from '@/lib/options'
import MaterialPicker from '@/modules/furniture/components/MaterialPicker.vue'

/** The inspector for several parts at once: what they share can be read and set for all of them. */
const props = defineProps<{
  parts: FurniturePart[]
  materials: Material[]
  currency: string
}>()

const emit = defineEmits<{
  /** The same size along one axis for every part that can take it. */
  resize: [axis: PartAxis, size: number, from: FurniturePart[]]
  /** Close the corners they form at an angle. */
  miter: []
  move: [offset: [number, number, number]]
  turn: [axis: PartAxis]
  role: [role: PartRole]
  material: [id: number]
  /** Keeps them as a module, to use again. */
  saveModule: []
  duplicate: []
  remove: []
}>()

const AXES = [
  { axis: 0, size: 'Largura (X)', position: 'X', name: 'X' },
  { axis: 1, size: 'Altura (Y)', position: 'Y', name: 'Y' },
  { axis: 2, size: 'Prof. (Z)', position: 'Z', name: 'Z' },
] as const

/** The parts before a size was typed, so fasteners are placed from there. */
const sizedFrom = ref<FurniturePart[]>([])
const byId = computed(() => new Map(props.materials.map(m => [m.id, m])))
const box = computed(() => groupBox(props.parts))
const outer = computed(() => AXES.map(({ axis }) => box.value.max[axis] - box.value.min[axis]) as [number, number, number])

/** Per axis: how many parts can change that size, and the size when they all agree. */
const sizes = computed(() => AXES.map((entry) => {
  const able = props.parts.filter(p => stretchableAxes(p, MaterialSpec.of(byId.value.get(p.material_id))).includes(entry.axis))
  return { ...entry, able: able.length, value: common(able.map(p => sizeOf(p)[entry.axis])) }
}))
const role = computed(() => common(props.parts.map(p => p.role)))
const material = computed(() => common(props.parts.map(p => p.material_id)))

function common<T>(values: T[]): T | null {
  return values.length && values.every(v => v === values[0]) ? values[0]! : null
}

function moveTo(axis: PartAxis, value: number | null) {
  if (value === null)
    return
  const offset: [number, number, number] = [0, 0, 0]
  offset[axis] = value - box.value.min[axis]
  emit('move', offset)
}
</script>

<template>
  <div class="grid" data-testid="group-properties">
    <div class="flex items-center gap-1 border-b px-3 py-2.5">
      <p class="min-w-0 flex-1 text-sm font-medium" data-testid="group-title">
        {{ parts.length }} peças selecionadas
      </p>
      <Button size="icon-sm" variant="ghost" aria-label="Salvar como módulo" title="Salvar como módulo" data-testid="group-save-module" @click="emit('saveModule')">
        <PackagePlus />
      </Button>
      <Button size="icon-sm" variant="ghost" aria-label="Clonar peças" title="Clonar (Ctrl+D)" @click="emit('duplicate')">
        <Copy />
      </Button>
      <Button size="icon-sm" variant="ghost" class="text-destructive hover:text-destructive" aria-label="Excluir peças" title="Excluir (Delete)" @click="emit('remove')">
        <Trash2 />
      </Button>
    </div>

    <InspectorSection id="group-size" title="Medidas" :icon="Ruler" :summary="formatDims(...outer)">
      <div class="grid grid-cols-3 gap-2" @focusin="sizedFrom = [...parts]">
        <NumberField
          v-for="s in sizes"
          :key="s.name"
          :model-value="s.value"
          :label="s.size"
          suffix="mm"
          :min="1"
          :placeholder="s.able ? 'várias' : 'fixa'"
          :class="{ 'pointer-events-none opacity-50': !s.able }"
          :data-testid="`group-size-${s.name.toLowerCase()}`"
          @update:model-value="value => value !== null && value >= 1 && emit('resize', s.axis, value, sizedFrom)"
        />
      </div>
      <p class="text-muted-foreground text-[11px] leading-snug">
        Digite uma medida para deixar todas iguais; a espessura das chapas e a seção dos tubos não mudam.
        No 3D, <kbd>S</kbd> estica o conjunto pelas faces.
      </p>
    </InspectorSection>

    <InspectorSection id="group-miter" title="Cantos" :icon="TriangleRight">
      <Button size="sm" variant="outline" data-testid="group-miter" @click="emit('miter')">
        <TriangleRight /> Unir em 45°
      </Button>
      <p class="text-muted-foreground text-[11px] leading-snug">
        Leva as pontas até o canto de fora e corta as duas em ângulo. Funciona com tubos, sarrafos e chapas; com o quadro
        inteiro selecionado, fecha os quatro cantos.
      </p>
    </InspectorSection>

    <InspectorSection id="group-position" title="Posição do conjunto" :icon="Move3d">
      <div class="grid grid-cols-3 gap-2">
        <NumberField
          v-for="a in AXES"
          :key="a.name"
          :model-value="box.min[a.axis]"
          :label="a.position"
          suffix="mm"
          :min="a.axis === 1 ? 0 : undefined"
          :data-testid="`group-position-${a.name.toLowerCase()}`"
          @update:model-value="value => moveTo(a.axis, value)"
        />
      </div>
      <div class="flex items-center gap-1">
        <span class="text-muted-foreground mr-auto text-xs">Girar o conjunto 90° em torno de</span>
        <Button v-for="a in AXES" :key="a.name" size="xs" variant="outline" :aria-label="`Girar o conjunto 90° em torno de ${a.name}`" @click="emit('turn', a.axis)">
          <RotateCw /> {{ a.name }}
        </Button>
      </div>
    </InspectorSection>

    <InspectorSection id="group-material" title="Material" :icon="Layers" :summary="material === null ? 'Vários' : undefined">
      <MaterialPicker
        :model-value="material"
        :materials="materials"
        :currency="currency"
        title="Material das peças"
        @update:model-value="value => value !== null && emit('material', value)"
      />
      <p class="text-muted-foreground text-[11px] leading-snug">
        Trocar o material ajusta a espessura ou a seção de cada peça à dele.
      </p>
    </InspectorSection>

    <InspectorSection id="group-role" title="Função" :icon="Shapes" :summary="role === null ? 'Várias' : undefined">
      <IconToggleGroup
        :model-value="role"
        :options="PART_ROLE_OPTIONS"
        labels="below"
        label="Função das peças"
        @update:model-value="value => value && emit('role', value as PartRole)"
      />
    </InspectorSection>
  </div>
</template>
