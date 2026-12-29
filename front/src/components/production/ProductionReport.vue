<script setup lang="ts">
import type { BillOfMaterials } from '@/domain/production'
import CutPlanView from '@/components/production/CutPlanView.vue'
import ProductionBom from '@/components/production/ProductionBom.vue'
import { useMoney } from '@/composables/useMoney'
import { formatDims } from '@/lib/format'

/**
 * The printable report (Imprimir / PDF): rendered straight under <body> only
 * while printing, in the light theme, with the rest of the app hidden.
 */
defineProps<{
  bom: BillOfMaterials
  name: string
  size?: { width_mm: number, height_mm: number, depth_mm: number }
  furniture?: Array<{ name: string, quantity: number }>
  date: Date
}>()

const { money } = useMoney()
</script>

<template>
  <Teleport to="body">
    <div class="production-print bg-background text-foreground" data-testid="production-print">
      <header class="mb-6 flex items-end justify-between gap-4 border-b pb-3">
        <div>
          <p class="text-muted-foreground text-xs">
            Martellus · BOM e plano de corte
          </p>
          <h1 class="text-xl font-semibold">
            {{ name || 'Sem nome' }}
          </h1>
          <p class="text-muted-foreground text-xs tabular-nums">
            <template v-if="size">
              {{ formatDims(size.width_mm, size.height_mm, size.depth_mm) }} (L × A × P) ·
            </template>{{ bom.partCount }} peças
          </p>
          <p v-if="furniture" class="text-xs">
            {{ furniture.map(f => (f.quantity > 1 ? `${f.quantity}× ${f.name}` : f.name)).join(', ') }}
          </p>
        </div>
        <div class="text-right text-xs tabular-nums">
          <p class="text-muted-foreground">
            {{ date.toLocaleString('pt-BR', { dateStyle: 'long', timeStyle: 'short' }) }}
          </p>
          <p class="text-base font-semibold">
            {{ money(bom.total) }}
          </p>
        </div>
      </header>

      <h2 class="mb-3 text-base font-semibold">
        Lista de materiais
      </h2>
      <ProductionBom :bom="bom" :several="Boolean(furniture)" print />

      <h2 class="mt-8 mb-3 text-base font-semibold break-before-page">
        Plano de corte
      </h2>
      <CutPlanView :bom="bom" print />
    </div>
  </Teleport>
</template>

<style>
/* Hidden on screen; printed alone, in the light theme even when the app is dark. */
.production-print {
  display: none;
  --background: oklch(1 0 0);
  --foreground: oklch(0.141 0.005 285.823);
  --muted: oklch(0.967 0.001 286.375);
  --muted-foreground: oklch(0.45 0.016 285.938);
  --border: oklch(0.88 0.004 286.32);
  --destructive: oklch(0.577 0.245 27.325);
  color-scheme: light;
  print-color-adjust: exact;
  -webkit-print-color-adjust: exact;
}

@media print {
  @page {
    size: A4;
    margin: 12mm;
  }

  html:has(body.printing-production),
  body.printing-production {
    height: auto !important;
    overflow: visible !important;
    background: white !important;
  }

  body.printing-production > *:not(.production-print) {
    display: none !important;
  }

  body.printing-production > .production-print {
    display: block;
  }

  .production-print tr {
    break-inside: avoid;
  }
}
</style>
