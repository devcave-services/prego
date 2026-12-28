<script setup lang="ts">
import type { HouseIssue } from '@/domain/house'
import type { Opening, Room } from '@/types'
import { ArrowLeft, Ruler, Trash2, TriangleAlert } from '@lucide/vue'
import { computed } from 'vue'
import NumberField from '@/components/NumberField.vue'
import IconToggleGroup from '@/components/editor/IconToggleGroup.vue'
import InspectorSection from '@/components/editor/InspectorSection.vue'
import IssueCard from '@/components/editor/IssueCard.vue'
import PropertyField from '@/components/editor/PropertyField.vue'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { OPENING_LIMITS } from '@/domain/house'
import { formatNumber, openingKindLabels, wallSideLabels } from '@/lib/format'
import { DOOR_HINGE_OPTIONS, DOOR_SWING_OPTIONS, OPENING_KIND_OPTIONS, optionOf, WALL_SIDE_OPTIONS } from '@/lib/options'

/** The selected door, window or passage: its kind, wall, where along it, size, and how a door opens. */
const props = defineProps<{
  opening: Opening
  room: Room
  issues: HouseIssue[]
}>()

const emit = defineEmits<{
  update: [patch: Partial<Omit<Opening, 'uid'>>]
  back: []
  remove: []
}>()

const icon = computed(() => optionOf(OPENING_KIND_OPTIONS, props.opening.kind)?.icon)
const wallLength = computed(() => props.opening.wall === 'top' || props.opening.wall === 'bottom' ? props.room.width_mm : props.room.depth_mm)
const remaining = computed(() => wallLength.value - props.opening.offset_mm - props.opening.width_mm)
const fromLabel = computed(() => props.opening.wall === 'top' || props.opening.wall === 'bottom' ? 'da esquerda' : 'de cima')
</script>

<template>
  <div>
    <div class="flex items-start gap-2 border-b px-3 py-3">
      <Tooltip>
        <TooltipTrigger as-child>
          <Button size="icon-sm" variant="ghost" aria-label="Voltar ao cômodo" @click="emit('back')">
            <ArrowLeft />
          </Button>
        </TooltipTrigger>
        <TooltipContent>Voltar para {{ room.name }}</TooltipContent>
      </Tooltip>
      <component :is="icon" class="text-muted-foreground mt-1 size-4 shrink-0" />
      <div class="min-w-0 flex-1">
        <h3 class="font-medium" data-testid="opening-title">
          {{ openingKindLabels[opening.kind] }}
        </h3>
        <p class="text-muted-foreground text-xs">
          {{ room.name }} · {{ wallSideLabels[opening.wall].toLowerCase() }}
        </p>
      </div>
      <Tooltip>
        <TooltipTrigger as-child>
          <Button size="icon-sm" variant="ghost" class="text-destructive hover:text-destructive" aria-label="Remover abertura" data-testid="opening-remove" @click="emit('remove')">
            <Trash2 />
          </Button>
        </TooltipTrigger>
        <TooltipContent>Remover <kbd class="ml-1 opacity-70">Del</kbd></TooltipContent>
      </Tooltip>
    </div>

    <div class="grid gap-3 border-b px-3 py-3">
      <PropertyField label="Tipo">
        <IconToggleGroup
          :model-value="opening.kind"
          :options="OPENING_KIND_OPTIONS"
          labels
          label="Tipo de abertura"
          data-testid="opening-kind"
          @update:model-value="value => value && emit('update', { kind: value })"
        />
      </PropertyField>
      <PropertyField label="Parede" :hint="wallSideLabels[opening.wall]">
        <IconToggleGroup
          :model-value="opening.wall"
          :options="WALL_SIDE_OPTIONS"
          label="Parede"
          data-testid="opening-wall"
          @update:model-value="value => value && emit('update', { wall: value })"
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
          :min="OPENING_LIMITS.minSize"
          :max="OPENING_LIMITS.maxWidth"
          data-testid="opening-width"
          @update:model-value="value => emit('update', { width_mm: value ?? OPENING_LIMITS.minSize })"
        />
        <NumberField
          :model-value="opening.height_mm"
          label="Altura"
          suffix="mm"
          :step="50"
          :min="OPENING_LIMITS.minSize"
          :max="OPENING_LIMITS.maxHeight"
          @update:model-value="value => emit('update', { height_mm: value ?? OPENING_LIMITS.minSize })"
        />
        <NumberField
          :model-value="opening.offset_mm"
          :label="`Distância ${fromLabel}`"
          suffix="mm"
          :step="50"
          :min="0"
          :max="wallLength"
          data-testid="opening-offset"
          @update:model-value="value => emit('update', { offset_mm: value ?? 0 })"
        />
        <NumberField
          v-if="opening.kind === 'window'"
          :model-value="opening.sill_mm"
          label="Peitoril"
          suffix="mm"
          :step="50"
          :min="0"
          :max="OPENING_LIMITS.maxSill"
          @update:model-value="value => emit('update', { sill_mm: value ?? 0 })"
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
          @update:model-value="value => value && emit('update', { hinge: value })"
        />
      </PropertyField>
      <PropertyField label="Abre para" hint="Para dentro ocupa o piso deste cômodo; para fora, o do vizinho.">
        <IconToggleGroup
          :model-value="opening.swing"
          :options="DOOR_SWING_OPTIONS"
          labels
          label="Sentido de abertura"
          data-testid="opening-swing"
          @update:model-value="value => value && emit('update', { swing: value })"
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
