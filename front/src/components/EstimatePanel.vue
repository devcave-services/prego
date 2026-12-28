<script setup lang="ts">
import { CircleAlert, Info, TriangleAlert } from '@lucide/vue'
import type { Estimate, EstimateAlert } from '@/lib/estimate'
import ColorSwatch from '@/components/ColorSwatch.vue'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { formatCurrency, formatNumber, materialUnitLabels } from '@/lib/format'

const props = withDefaults(defineProps<{
  estimate: Estimate
  currency: string
  /** Offer per-part fixes (only meaningful inside the furniture designer). */
  actions?: boolean
}>(), {
  actions: true,
})

const emit = defineEmits<{
  select: [uid: string]
  split: [uid: string]
  fixThickness: [uid: string]
}>()

const icons = { info: Info, warning: TriangleAlert, error: CircleAlert }
const tones = {
  info: 'border-primary/30 bg-selected text-primary',
  warning: 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300',
  error: 'border-destructive/40 bg-destructive/10 text-destructive',
}

function action(alert: EstimateAlert): { label: string, run: () => void } | null {
  if (!props.actions || !alert.part_uid)
    return null

  const uid = alert.part_uid
  if (alert.code === 'oversize')
    return { label: 'Dividir peça', run: () => emit('split', uid) }
  if (alert.code === 'thickness')
    return { label: 'Ajustar espessura', run: () => emit('fixThickness', uid) }

  return null
}
</script>

<template>
  <div class="grid gap-4">
    <div v-if="estimate.alerts.length" class="grid gap-2">
      <div
        v-for="(alert, i) in estimate.alerts"
        :key="i"
        class="grid grid-cols-[auto_1fr] gap-x-2 gap-y-1.5 rounded-lg border px-2.5 py-2 text-xs"
        :class="tones[alert.level]"
      >
        <component :is="icons[alert.level]" class="mt-0.5 size-3.5" />
        <button
          type="button"
          class="text-left"
          :class="{ 'cursor-pointer hover:underline': actions && alert.part_uid }"
          :disabled="!actions || !alert.part_uid"
          @click="alert.part_uid && emit('select', alert.part_uid)"
        >
          {{ alert.message }}
        </button>
        <div v-if="action(alert)" class="col-start-2">
          <Button size="xs" variant="outline" @click="action(alert)!.run()">
            {{ action(alert)!.label }}
          </Button>
        </div>
      </div>
    </div>
    <p v-else class="text-muted-foreground rounded-lg border border-dashed px-3 py-2 text-xs">
      Nenhum alerta: todas as peças cabem no material em estoque.
    </p>

    <div class="grid gap-2">
      <h3 class="text-xs font-medium">
        Materiais
      </h3>
      <div v-for="line in estimate.lines" :key="line.material.id" class="flex items-start gap-2 text-xs">
        <ColorSwatch :color="line.material.color" :texture="line.material.texture" class="mt-0.5" />
        <div class="min-w-0 flex-1">
          <div class="truncate font-medium">
            {{ line.material.name }}
          </div>
          <div class="text-muted-foreground tabular-nums">
            <template v-if="line.linear">
              {{ line.parts }} cortes · {{ formatNumber(line.length_m, 2) }} m ·
              {{ line.stock_units }} {{ line.stock_units === 1 ? 'barra' : 'barras' }}
            </template>
            <template v-else>
              {{ line.parts }} peças · {{ formatNumber(line.area_m2, 2) }} m² ·
              {{ line.stock_units }} {{ materialUnitLabels[line.material.unit] }}{{ line.stock_units === 1 ? '' : 's' }}
            </template>
          </div>
        </div>
        <span class="tabular-nums">{{ formatCurrency(line.cost, currency) }}</span>
      </div>
      <p v-if="!estimate.lines.length" class="text-muted-foreground text-xs">
        Sem peças.
      </p>
    </div>

    <div v-if="estimate.banding.length" class="grid gap-2" data-testid="estimate-banding">
      <h3 class="text-xs font-medium">
        Fita de borda
      </h3>
      <div v-for="(line, i) in estimate.banding" :key="i" class="flex items-center gap-2 text-xs">
        <ColorSwatch :color="line.tape?.color ?? '#a1a1aa'" :texture="line.tape?.texture" />
        <span class="min-w-0 flex-1 truncate">{{ line.tape?.name ?? 'Sem fita cadastrada' }}</span>
        <span class="text-muted-foreground tabular-nums">{{ formatNumber(line.length_m, 1) }} m</span>
        <span class="tabular-nums">{{ line.tape ? formatCurrency(line.cost, currency) : '—' }}</span>
      </div>
    </div>

    <div v-if="estimate.accessories.length" class="grid gap-2">
      <h3 class="text-xs font-medium">
        Ferragens e acabamentos
      </h3>
      <div v-for="line in estimate.accessories" :key="line.material.id" class="flex items-center gap-2 text-xs">
        <ColorSwatch :color="line.material.color" :texture="line.material.texture" />
        <span class="min-w-0 flex-1 truncate">{{ line.material.name }}</span>
        <span class="text-muted-foreground tabular-nums">{{ formatNumber(line.quantity) }} ×</span>
        <span class="tabular-nums">{{ formatCurrency(line.cost, currency) }}</span>
      </div>
    </div>

    <Separator />

    <div class="flex items-baseline justify-between">
      <span class="text-sm font-medium">Total estimado</span>
      <span class="text-lg font-semibold tabular-nums">{{ formatCurrency(estimate.total, currency) }}</span>
    </div>
  </div>
</template>
