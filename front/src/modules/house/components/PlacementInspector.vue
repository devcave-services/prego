<script setup lang="ts">
import type { HouseIssue, PlacedFurniture } from '@/domain/house'
import type { Placement, Room } from '@/types'
import { ArrowUpToLine, Copy, Move3d, PencilRuler, RotateCcw, RotateCw, Ruler, Trash2, TriangleAlert } from '@lucide/vue'
import { computed } from 'vue'
import NumberField from '@/components/NumberField.vue'
import IconToggleGroup from '@/components/editor/IconToggleGroup.vue'
import InspectorSection from '@/components/editor/InspectorSection.vue'
import IssueCard from '@/components/editor/IssueCard.vue'
import PropertyField from '@/components/editor/PropertyField.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { normalizeAngle } from '@/domain/house'
import { formatDims, formatNumber, mountingLabels } from '@/lib/format'
import { FACING_OPTIONS } from '@/lib/options'

/** The selected furniture on the plan: where it stands, which way it faces, how high it hangs, and what's wrong with it. */
const props = defineProps<{
  item: PlacedFurniture
  room: Room | undefined
  issues: HouseIssue[]
}>()

const emit = defineEmits<{
  update: [patch: Partial<Omit<Placement, 'uid'>>]
  rotate: [deltaDeg: number]
  againstWall: []
  duplicate: []
  remove: []
}>()

const placement = computed(() => props.item.placement)
const furniture = computed(() => props.item.furniture)
const facing = computed(() => {
  const value = String(normalizeAngle(placement.value.rotation_deg))
  return FACING_OPTIONS.some(o => o.value === value) ? value as typeof FACING_OPTIONS[number]['value'] : null
})
const hangs = computed(() => props.item.mounting === 'wall')
const ceilingGap = computed(() => props.room ? props.room.height_mm - props.item.top : null)
const problems = computed(() => props.issues.filter(i => i.level !== 'info'))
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
        <Tooltip>
          <TooltipTrigger as-child>
            <Button size="icon-sm" variant="ghost" as-child aria-label="Abrir no designer">
              <RouterLink :to="`/moveis/${furniture.id}`">
                <PencilRuler />
              </RouterLink>
            </Button>
          </TooltipTrigger>
          <TooltipContent>Abrir no designer de móveis</TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger as-child>
            <Button size="icon-sm" variant="ghost" aria-label="Duplicar" @click="emit('duplicate')">
              <Copy />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Duplicar <kbd class="ml-1 opacity-70">Ctrl+D</kbd></TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger as-child>
            <Button size="icon-sm" variant="ghost" class="text-destructive hover:text-destructive" aria-label="Remover da planta" data-testid="placement-remove" @click="emit('remove')">
              <Trash2 />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Remover da planta <kbd class="ml-1 opacity-70">Del</kbd></TooltipContent>
        </Tooltip>
      </div>
    </div>

    <InspectorSection id="house-position" title="Posição" :icon="Move3d">
      <div class="grid grid-cols-2 gap-2">
        <NumberField :model-value="placement.x_mm" label="Centro X" suffix="mm" :step="10" @update:model-value="v => emit('update', { x_mm: v ?? 0 })" />
        <NumberField :model-value="placement.z_mm" label="Centro Z" suffix="mm" :step="10" @update:model-value="v => emit('update', { z_mm: v ?? 0 })" />
      </div>
      <Button variant="outline" size="sm" data-testid="against-wall" @click="emit('againstWall')">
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
          @update:model-value="value => value !== null && emit('update', { rotation_deg: Number(value) })"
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
            @update:model-value="v => emit('update', { rotation_deg: v ?? 0 })"
          />
        </div>
        <Tooltip>
          <TooltipTrigger as-child>
            <Button variant="outline" size="icon" aria-label="Girar 15° anti-horário" @click="emit('rotate', 15)">
              <RotateCcw />
            </Button>
          </TooltipTrigger>
          <TooltipContent>15° anti-horário</TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger as-child>
            <Button variant="outline" size="icon" aria-label="Girar 15° horário" @click="emit('rotate', -15)">
              <RotateCw />
            </Button>
          </TooltipTrigger>
          <TooltipContent>15° horário</TooltipContent>
        </Tooltip>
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
        :max="3000"
        data-testid="elevation"
        @update:model-value="v => emit('update', { elevation_mm: v ?? 0 })"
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
