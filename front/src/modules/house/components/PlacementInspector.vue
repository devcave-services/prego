<script setup lang="ts">
import type { PlacedFurniture } from '@/domain/house'
import type { Placement } from '@/types'
import { ArrowUpToLine, Copy, Move3d, PencilRuler, RotateCcw, RotateCw, Ruler, Trash2, TriangleAlert } from '@lucide/vue'
import { computed } from 'vue'
import NumberField from '@/components/NumberField.vue'
import IconToggleGroup from '@/components/editor/IconToggleGroup.vue'
import InspectorSection from '@/components/editor/InspectorSection.vue'
import IssueCard from '@/components/editor/IssueCard.vue'
import PropertyField from '@/components/editor/PropertyField.vue'
import ToolButton from '@/components/editor/ToolButton.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { normalizeAngle } from '@/domain/house'
import { formatDims, formatNumber, mountingLabels } from '@/lib/format'
import { FACING_OPTIONS } from '@/lib/options'
import { useHouseSession } from '@/modules/house/editor/HouseSession'
import { LIMITS } from '@/engine/rules'

/** The selected furniture on the plan: where it stands, which way it faces, how high it hangs, and what's wrong with it. */
const props = defineProps<{ item: PlacedFurniture }>()

const { doc, plan, selection: { issues }, placements } = useHouseSession()
const update = (patch: Partial<Omit<Placement, 'uid'>>) => doc.value.updatePlacement(props.item.uid, patch)

const room = computed(() => plan.value.roomOf(props.item))
const placement = computed(() => props.item.placement)
const furniture = computed(() => props.item.furniture)
const facing = computed(() => {
  const value = String(normalizeAngle(placement.value.rotation_deg))
  return FACING_OPTIONS.some(o => o.value === value) ? value as typeof FACING_OPTIONS[number]['value'] : null
})
const hangs = computed(() => props.item.mounting === 'wall')
const ceilingGap = computed(() => room.value ? room.value.height_mm - props.item.top : null)
const problems = computed(() => issues.value.filter(i => i.level !== 'info'))
</script>

<template>
  <div>
    <div class="flex items-start gap-2 border-b px-3 py-3">
      <div class="min-w-0 flex-1">
        <h3 class="truncate font-medium" data-testid="placement-name">
          {{ furniture.name }}
        </h3>
        <p class="text-muted-foreground text-xs tabular-nums">
          {{ formatDims(furniture.width_mm, furniture.height_mm, furniture.depth_mm) }}
        </p>
        <div class="mt-1.5 flex flex-wrap gap-1">
          <Badge variant="outline">
            {{ room?.name ?? 'Fora dos cômodos' }}
          </Badge>
          <Badge variant="secondary">
            {{ mountingLabels[item.mounting] }}
          </Badge>
        </div>
      </div>
      <div class="flex shrink-0 items-center">
        <Button size="icon-sm" variant="ghost" as-child aria-label="Abrir no designer" title="Abrir no designer de móveis">
          <RouterLink :to="`/moveis/${furniture.id}`">
            <PencilRuler />
          </RouterLink>
        </Button>
        <ToolButton :icon="Copy" label="Duplicar" shortcut="Ctrl+D" @click="placements.duplicate()" />
        <ToolButton :icon="Trash2" label="Remover da planta" shortcut="Del" class="text-destructive hover:text-destructive" data-testid="placement-remove" @click="placements.remove()" />
      </div>
    </div>

    <InspectorSection id="house-position" title="Posição" :icon="Move3d">
      <div class="grid grid-cols-2 gap-2">
        <NumberField :model-value="placement.x_mm" label="Centro X" suffix="mm" :step="10" @update:model-value="value => update({ x_mm: value })" />
        <NumberField :model-value="placement.z_mm" label="Centro Z" suffix="mm" :step="10" @update:model-value="value => update({ z_mm: value })" />
      </div>
      <Button variant="outline" size="sm" data-testid="against-wall" @click="placements.againstWall()">
        <ArrowUpToLine /> Encostar na parede mais próxima
      </Button>
    </InspectorSection>

    <InspectorSection id="house-rotation" title="Rotação" :icon="RotateCw" :summary="`${formatNumber(placement.rotation_deg)}°`">
      <PropertyField label="Frente virada para">
        <IconToggleGroup
          :model-value="facing"
          :options="FACING_OPTIONS"
          label="Direção da frente"
          data-testid="facing"
          @update:model-value="value => value !== null && update({ rotation_deg: Number(value) })"
        />
      </PropertyField>
      <div class="flex items-end gap-2">
        <div class="flex-1">
          <NumberField
            :model-value="placement.rotation_deg"
            label="Ângulo"
            suffix="°"
            :step="15"
            data-testid="rotation"
            @update:model-value="value => update({ rotation_deg: value })"
          />
        </div>
        <ToolButton :icon="RotateCcw" label="Girar 15° anti-horário" variant="outline" size="icon" @click="placements.turn(15)" />
        <ToolButton :icon="RotateCw" label="Girar 15° horário" variant="outline" size="icon" @click="placements.turn(-15)" />
      </div>
      <p class="text-muted-foreground text-[11px]">
        <kbd>R</kbd> gira 90° · <kbd>Shift+R</kbd> volta 90° · <kbd>E</kbd> liga o anel de rotação no 3D.
      </p>
    </InspectorSection>

    <InspectorSection id="house-height" title="Altura" :icon="Ruler" :summary="item.bottom ? `a ${formatNumber(item.bottom)} mm do chão` : 'no chão'">
      <NumberField
        :model-value="placement.elevation_mm"
        label="Distância do chão até a base"
        suffix="mm"
        :step="50"
        :min="0"
        :max="LIMITS.furniture_max_elevation_mm"
        data-testid="elevation"
        @update:model-value="value => update({ elevation_mm: value })"
      />
      <p class="text-muted-foreground text-[11px] leading-snug">
        <template v-if="hangs">
          Fica pendurado na parede: a base a {{ formatNumber(item.bottom) }} mm e o topo a {{ formatNumber(item.top) }} mm.
        </template>
        <template v-else>
          Móvel de chão: deixe em 0 para ele se apoiar no piso.
        </template>
        <template v-if="ceilingGap !== null">
          Sobram {{ formatNumber(ceilingGap) }} mm até o teto.
        </template>
      </p>
    </InspectorSection>

    <InspectorSection id="house-issues" title="Restrições" :icon="TriangleAlert" :summary="problems.length ? String(problems.length) : 'ok'">
      <ul v-if="problems.length" class="grid gap-2">
        <IssueCard v-for="issue in problems" :key="issue.id" :level="issue.level" :title="issue.title" :message="issue.message" :hint="issue.hint" />
      </ul>
      <p v-else class="text-muted-foreground text-xs">
        Dentro do cômodo, sem bater em nada, sem tapar portas nem janelas e com espaço para abrir.
      </p>
    </InspectorSection>
  </div>
</template>
