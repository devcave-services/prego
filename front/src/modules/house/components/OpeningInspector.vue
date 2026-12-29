<script setup lang="ts">
import type { Opening, Room } from '@/types'
import { ArrowLeft, Ruler, Trash2, TriangleAlert } from '@lucide/vue'
import { computed } from 'vue'
import NumberField from '@/components/NumberField.vue'
import IconToggleGroup from '@/components/editor/IconToggleGroup.vue'
import InspectorSection from '@/components/editor/InspectorSection.vue'
import IssueCard from '@/components/editor/IssueCard.vue'
import PropertyField from '@/components/editor/PropertyField.vue'
import ToolButton from '@/components/editor/ToolButton.vue'
import { formatNumber, openingKindLabels, wallSideLabels } from '@/lib/format'
import { DOOR_HINGE_OPTIONS, DOOR_SWING_OPTIONS, OPENING_KIND_OPTIONS, optionOf, WALL_SIDE_OPTIONS } from '@/lib/options'
import { useHouseSession } from '@/modules/house/editor/HouseSession'
import { LIMITS } from '@/engine/rules'

/** The selected door, window or passage: its kind, wall, where along it, size, and how a door opens. */
const props = defineProps<{
  opening: Opening
  room: Room
}>()

const house = useHouseSession()
const { doc, selection } = house
const { issues } = selection
const update = (patch: Partial<Omit<Opening, 'uid'>>) => doc.value.updateOpening(props.room.uid, props.opening.uid, patch)

const icon = computed(() => optionOf(OPENING_KIND_OPTIONS, props.opening.kind)?.icon)
const wallLength = computed(() => props.opening.wall === 'top' || props.opening.wall === 'bottom' ? props.room.width_mm : props.room.depth_mm)
const remaining = computed(() => wallLength.value - props.opening.offset_mm - props.opening.width_mm)
const fromLabel = computed(() => props.opening.wall === 'top' || props.opening.wall === 'bottom' ? 'da esquerda' : 'de cima')
</script>

<template>
  <div>
    <div class="flex items-start gap-2 border-b px-3 py-3">
      <ToolButton :icon="ArrowLeft" :label="`Voltar para ${room.name}`" @click="selection.leave()" />
      <component :is="icon" class="text-muted-foreground mt-1 size-4 shrink-0" />
      <div class="min-w-0 flex-1">
        <h3 class="font-medium" data-testid="opening-title">
          {{ openingKindLabels[opening.kind] }}
        </h3>
        <p class="text-muted-foreground text-xs">
          {{ room.name }} · {{ wallSideLabels[opening.wall].toLowerCase() }}
        </p>
      </div>
      <ToolButton :icon="Trash2" label="Remover abertura" shortcut="Del" class="text-destructive hover:text-destructive" data-testid="opening-remove" @click="house.removeSelected()" />
    </div>

    <div class="grid gap-3 border-b px-3 py-3">
      <PropertyField label="Tipo">
        <IconToggleGroup
          :model-value="opening.kind"
          :options="OPENING_KIND_OPTIONS"
          labels
          label="Tipo de abertura"
          data-testid="opening-kind"
          @update:model-value="value => value && update({ kind: value })"
        />
      </PropertyField>
      <PropertyField label="Parede" :hint="wallSideLabels[opening.wall]">
        <IconToggleGroup
          :model-value="opening.wall"
          :options="WALL_SIDE_OPTIONS"
          label="Parede"
          data-testid="opening-wall"
          @update:model-value="value => value && update({ wall: value })"
        />
      </PropertyField>
    </div>

    <InspectorSection id="opening-size" title="Medidas" :icon="Ruler" :summary="`${formatNumber(opening.width_mm)} × ${formatNumber(opening.height_mm)} mm`">
      <div class="grid grid-cols-2 gap-2">
        <NumberField
          :model-value="opening.width_mm"
          label="Largura"
          suffix="mm"
          :step="50"
          :min="LIMITS.opening_min_mm"
          :max="LIMITS.opening_max_width_mm"
          data-testid="opening-width"
          @update:model-value="value => update({ width_mm: value })"
        />
        <NumberField
          :model-value="opening.height_mm"
          label="Altura"
          suffix="mm"
          :step="50"
          :min="LIMITS.opening_min_mm"
          :max="LIMITS.opening_max_height_mm"
          @update:model-value="value => update({ height_mm: value })"
        />
        <NumberField
          :model-value="opening.offset_mm"
          :label="`Distância ${fromLabel}`"
          suffix="mm"
          :step="50"
          :min="0"
          :max="wallLength"
          data-testid="opening-offset"
          @update:model-value="value => update({ offset_mm: value })"
        />
        <NumberField
          v-if="opening.kind === 'window'"
          :model-value="opening.sill_mm"
          label="Peitoril"
          suffix="mm"
          :step="50"
          :min="0"
          :max="LIMITS.opening_max_sill_mm"
          @update:model-value="value => update({ sill_mm: value })"
        />
      </div>
      <p class="text-muted-foreground text-[11px] leading-snug">
        Parede de {{ formatNumber(wallLength) }} mm: sobram {{ formatNumber(remaining) }} mm depois da abertura.
        Medidas que não cabem são ajustadas à parede e ao pé-direito.
      </p>
    </InspectorSection>

    <InspectorSection v-if="opening.kind === 'door'" id="opening-door" title="Folha da porta" :icon="icon">
      <PropertyField label="Dobradiça">
        <IconToggleGroup
          :model-value="opening.hinge"
          :options="DOOR_HINGE_OPTIONS"
          labels
          label="Lado da dobradiça"
          @update:model-value="value => value && update({ hinge: value })"
        />
      </PropertyField>
      <PropertyField label="Abre para" hint="Para dentro ocupa o piso deste cômodo; para fora, o do vizinho.">
        <IconToggleGroup
          :model-value="opening.swing"
          :options="DOOR_SWING_OPTIONS"
          labels
          label="Sentido de abertura"
          data-testid="opening-swing"
          @update:model-value="value => value && update({ swing: value })"
        />
      </PropertyField>
    </InspectorSection>

    <InspectorSection id="opening-issues" title="Restrições" :icon="TriangleAlert" :summary="issues.length ? String(issues.length) : 'livre'">
      <ul v-if="issues.length" class="grid gap-2">
        <IssueCard v-for="issue in issues" :key="issue.id" :level="issue.level" :title="issue.title" :message="issue.message" :hint="issue.hint" />
      </ul>
      <p v-else class="text-muted-foreground text-xs">
        Nada no caminho{{ opening.kind === 'door' ? ' da folha nem da passagem' : '' }}.
      </p>
    </InspectorSection>
  </div>
</template>
