<script setup lang="ts">
import type { PartAxis } from '@/domain/furniture'
import type { PartRole } from '@/types'
import { Copy, Layers, Move3d, PackagePlus, Ruler, Shapes, Trash2, TriangleRight } from '@lucide/vue'
import { computed } from 'vue'
import NumberField from '@/components/NumberField.vue'
import IconToggleGroup from '@/components/editor/IconToggleGroup.vue'
import InspectorSection from '@/components/editor/InspectorSection.vue'
import { Button } from '@/components/ui/button'
import { groupBox, sizeOf, stretchableAxes } from '@/domain/furniture'
import { MaterialSpec } from '@/domain/material'
import { formatDims } from '@/lib/format'
import { PART_ROLE_OPTIONS } from '@/lib/options'
import TurnButtons from '@/modules/furniture/components/TurnButtons.vue'
import UsedMaterials from '@/modules/furniture/components/UsedMaterials.vue'
import { useDesigner } from '@/modules/furniture/designer/Designer'
import { useMaterialsStore } from '@/stores'
import { round } from '@/lib/numbers'

/** The inspector for several parts at once: what they share can be read and set for all of them. */
const { selection, parts, catalog } = useDesigner()
const { parts: selected, uids } = selection.parts
const materials = useMaterialsStore()

const AXES = [
  { axis: 0, size: 'Largura (X)', position: 'X', name: 'X' },
  { axis: 1, size: 'Altura (Y)', position: 'Y', name: 'Y' },
  { axis: 2, size: 'Prof. (Z)', position: 'Z', name: 'Z' },
] as const

const box = computed(() => groupBox(selected.value))
const outer = computed(() => AXES.map(({ axis }) => box.value.max[axis] - box.value.min[axis]) as [number, number, number])

/** Per axis: how many parts can change that size, and the size when they all agree. */
const sizes = computed(() => AXES.map((entry) => {
  const able = selected.value.filter(p => stretchableAxes(p, MaterialSpec.of(materials.find(p.material_id))).includes(entry.axis))
  return { ...entry, able: able.length, value: common(able.map(p => sizeOf(p)[entry.axis])) }
}))
const role = computed(() => common(selected.value.map(p => p.role)))

function common<T>(values: T[]): T | null {
  return values.length && values.every(v => v === values[0]) ? values[0]! : null
}

function moveTo(axis: PartAxis, value: number) {
  const offset: [number, number, number] = [0, 0, 0]
  offset[axis] = value - box.value.min[axis]
  parts.move(offset)
}
</script>

<template>
  <div class="grid" data-testid="group-properties">
    <div class="flex items-center gap-1 border-b px-3 py-2.5">
      <p class="min-w-0 flex-1 text-sm font-medium" data-testid="group-title">
        {{ selected.length }} peças selecionadas
      </p>
      <Button size="icon-sm" variant="ghost" aria-label="Salvar como módulo" title="Salvar como módulo" data-testid="group-save-module" @click="catalog.askModule(uids)">
        <PackagePlus />
      </Button>
      <Button size="icon-sm" variant="ghost" aria-label="Clonar peças" title="Clonar (Ctrl+D)" @click="parts.duplicate()">
        <Copy />
      </Button>
      <Button size="icon-sm" variant="ghost" class="text-destructive hover:text-destructive" aria-label="Excluir peças" title="Excluir (Delete)" @click="parts.remove()">
        <Trash2 />
      </Button>
    </div>

    <InspectorSection id="group-size" title="Medidas" :icon="Ruler" :summary="formatDims(...outer)">
      <div class="grid grid-cols-3 gap-2">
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
          @update:model-value="value => value !== null && parts.resize(s.axis, value)"
        />
      </div>
      <p class="text-muted-foreground text-[11px] leading-snug">
        Digite uma medida para deixar todas iguais; a espessura das chapas e a seção dos tubos não mudam.
        No 3D, <kbd>S</kbd> estica o conjunto pelas faces.
      </p>
    </InspectorSection>

    <InspectorSection id="group-miter" title="Cantos" :icon="TriangleRight">
      <Button size="sm" variant="outline" data-testid="group-miter" @click="parts.joinMitred()">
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
          :model-value="round(box.min[a.axis])"
          :label="a.position"
          suffix="mm"
          :min="a.axis === 1 ? 0 : undefined"
          :data-testid="`group-position-${a.name.toLowerCase()}`"
          @update:model-value="value => moveTo(a.axis, value)"
        />
      </div>
      <TurnButtons subject="o conjunto" @turn="(axis, degrees) => parts.turn(axis, degrees)" />
    </InspectorSection>

    <InspectorSection id="group-material" title="Material" :icon="Layers">
      <UsedMaterials :parts="selected" :materials="materials.cuttable" @swap="(from, to) => parts.swapMaterial(selected, from, to)" />
    </InspectorSection>

    <InspectorSection id="group-role" title="Função" :icon="Shapes" :summary="role === null ? 'Várias' : undefined">
      <IconToggleGroup
        :model-value="role"
        :options="PART_ROLE_OPTIONS"
        labels="below"
        label="Função das peças"
        @update:model-value="value => value && parts.setRole(value as PartRole)"
      />
    </InspectorSection>
  </div>
</template>
