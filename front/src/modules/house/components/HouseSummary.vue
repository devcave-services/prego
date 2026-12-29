<script setup lang="ts">
import { ClipboardList } from '@lucide/vue'
import { computed } from 'vue'
import EstimatePanel from '@/components/EstimatePanel.vue'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { useMoney } from '@/composables/useMoney'
import { formatNumber } from '@/lib/format'
import { useHouseSession } from '@/modules/house/editor/HouseSession'

/** The house in numbers: what is in it, its description, and the cost of all its furniture. */
const house = useHouseSession()
const { draft, report: { analysis, estimate, furniture, totals } } = house
const { money } = useMoney()

const stats = computed(() => [
  { label: 'cômodos', value: formatNumber(draft.value.rooms.length) },
  { label: 'm²', value: formatNumber(totals.value.area, 1) },
  { label: 'móveis', value: formatNumber(draft.value.placements.length) },
  { label: 'portas e vãos', value: formatNumber(totals.value.doors) },
  { label: 'janelas', value: formatNumber(totals.value.windows) },
  { label: 'restrições', value: formatNumber(analysis.value.errors + analysis.value.warnings) },
])
</script>

<template>
  <dl class="grid grid-cols-3 gap-2 text-center">
    <div v-for="stat in stats" :key="stat.label" class="bg-muted/60 rounded-lg p-2">
      <dd class="text-lg font-semibold tabular-nums">
        {{ stat.value }}
      </dd>
      <dt class="text-muted-foreground text-xs">
        {{ stat.label }}
      </dt>
    </div>
  </dl>
  <div class="grid gap-1.5">
    <label for="house-description" class="text-muted-foreground text-xs">Descrição</label>
    <Textarea
      id="house-description"
      :model-value="draft.description ?? ''"
      rows="2"
      placeholder="Apartamento, endereço, observações…"
      @update:model-value="value => draft.description = String(value) || null"
    />
  </div>
  <Button variant="outline" size="sm" class="w-full" :disabled="!furniture.length" data-testid="summary-production" @click="house.openProduction()">
    <ClipboardList /> BOM e plano de corte
  </Button>
  <EstimatePanel :estimate="estimate" :actions="false" />
  <p class="text-muted-foreground text-xs">
    {{ money(estimate.total) }} considerando todos os móveis cortados juntos, aproveitando as sobras das chapas e barras.
  </p>
</template>
