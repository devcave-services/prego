<script setup lang="ts">
import type { ObjectActions } from '@/composables/ObjectActions'
import type { ObjectSize } from '@/domain/scene'
import type { SceneObject } from '@/types'
import { ArrowDownToLine, ArrowUpToLine, Box, CopyPlus, Move3d, Ruler, Trash2 } from '@lucide/vue'
import NumberField from '@/components/NumberField.vue'
import InspectorSection from '@/components/editor/InspectorSection.vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { OBJECT_LIMITS } from '@/domain/scene'
import { formatDims, formatNumber } from '@/lib/format'

/** The selected imported model: its size (always in proportion) and where it stands. */
defineProps<{ object: SceneObject, actions: ObjectActions }>()

const SIZES: Array<{ key: ObjectSize, label: string }> = [
  { key: 'width_mm', label: 'Largura' },
  { key: 'height_mm', label: 'Altura' },
  { key: 'depth_mm', label: 'Prof.' },
]
</script>

<template>
  <div>
    <div class="flex items-center gap-2 border-b px-3 py-3">
      <Box class="text-muted-foreground size-4 shrink-0" />
      <Input :model-value="object.name" class="h-8 flex-1" maxlength="120" aria-label="Nome do objeto" data-testid="object-name" @update:model-value="value => String(value).trim() && actions.update({ name: String(value) })" />
      <Button size="icon-sm" variant="ghost" aria-label="Clonar objeto" title="Clonar (Ctrl+D)" @click="actions.duplicate()">
        <CopyPlus />
      </Button>
      <Button size="icon-sm" variant="ghost" class="text-destructive hover:text-destructive" aria-label="Remover objeto" title="Remover (Del)" data-testid="object-remove" @click="actions.remove()">
        <Trash2 />
      </Button>
    </div>

    <InspectorSection id="object-size" title="Medidas" :icon="Ruler" :summary="formatDims(object.width_mm, object.height_mm, object.depth_mm)">
      <div class="grid grid-cols-3 gap-2">
        <NumberField v-for="s in SIZES" :key="s.key" :model-value="object[s.key]" :label="s.label" suffix="mm" :min="1" :max="OBJECT_LIMITS.maxSize" :data-testid="`object-${s.key}`" @update:model-value="value => actions.resize(s.key, value)" />
      </div>
      <p class="text-muted-foreground text-[11px] leading-snug">
        Mude uma medida e as outras acompanham, para o modelo não deformar.
      </p>
    </InspectorSection>

    <InspectorSection id="object-position" title="Posição" :icon="Move3d" :summary="`${formatNumber(object.y_mm)} mm do chão`">
      <div class="grid grid-cols-2 gap-2">
        <NumberField :model-value="object.x_mm" label="Posição X" suffix="mm" :step="10" @update:model-value="value => actions.update({ x_mm: value })" />
        <NumberField :model-value="object.z_mm" label="Posição Z" suffix="mm" :step="10" @update:model-value="value => actions.update({ z_mm: value })" />
        <NumberField :model-value="object.y_mm" label="Altura do chão" suffix="mm" :step="10" :min="0" :max="OBJECT_LIMITS.maxHeight" data-testid="object-y" @update:model-value="value => actions.update({ y_mm: value })" />
        <NumberField :model-value="object.rotation_deg" label="Giro" suffix="°" :step="15" :min="-180" :max="180" data-testid="object-rotation" @update:model-value="value => actions.update({ rotation_deg: value })" />
      </div>
      <div class="grid grid-cols-2 gap-2">
        <Button size="sm" variant="outline" title="Desce até a superfície logo abaixo" data-testid="object-rest-below" @click="actions.rest('below')">
          <ArrowDownToLine /> Apoiar
        </Button>
        <Button size="sm" variant="outline" title="Sobe para cima do que está neste ponto" data-testid="object-rest-top" @click="actions.rest('top')">
          <ArrowUpToLine /> Pôr em cima
        </Button>
      </div>
    </InspectorSection>

    <p class="text-muted-foreground px-3 py-3 text-xs">
      Só decorativo: não entra no custo, no plano de corte nem nas verificações.
    </p>
  </div>
</template>
