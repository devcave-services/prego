<script setup lang="ts">
import type { BillOfMaterials, SheetLayout } from '@/domain/production'
import { RotateCw, Scissors, TriangleAlert } from '@lucide/vue'
import ColorSwatch from '@/components/ColorSwatch.vue'
import CutBarDiagram from '@/components/production/CutBarDiagram.vue'
import CutSheetDiagram from '@/components/production/CutSheetDiagram.vue'
import { formatDims, formatNumber } from '@/lib/format'

/** The cut plan: each sheet drawn to scale with its pieces, and each bar with its cuts. */
const props = defineProps<{
  bom: BillOfMaterials
  /** Layout for the printed report (two sheets per row, no hover). */
  print?: boolean
}>()

/** "P2 ×2 · P3" for the caption under a sheet. */
function tally(sheet: SheetLayout): string {
  const counts = new Map<string, number>()
  for (const placed of sheet.pieces) {
    const label = props.bom.pieceLabel(placed.piece)
    counts.set(label, (counts.get(label) ?? 0) + 1)
  }

  return [...counts]
    .sort(([a], [b]) => a.localeCompare(b, 'pt-BR', { numeric: true }))
    .map(([label, n]) => (n > 1 ? `${label} ×${n}` : label))
    .join(' · ')
}

function percent(value: number): string {
  return `${formatNumber(value * 100)}%`
}
</script>

<template>
  <div class="grid gap-6">
    <p class="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
      <span class="inline-flex items-center gap-1"><Scissors class="size-3.5" /> Serra de {{ formatNumber(bom.plan.options.kerf, 1) }} mm entre as peças</span>
      <span>Refilo de {{ formatNumber(bom.plan.options.trim) }} mm em cada borda da chapa</span>
      <span v-if="bom.plan.options.allowRotation" class="inline-flex items-center gap-1"><RotateCw class="size-3.5" /> As peças podem girar 90° (sem sentido de veio)</span>
    </p>

    <section
      v-for="plan in bom.plan.sheetPlans"
      :key="plan.material.id"
      class="grid gap-3"
      :data-testid="`cut-plan-${plan.material.id}`"
    >
      <header class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 class="flex items-center gap-2 text-sm font-semibold">
          <ColorSwatch :color="plan.material.color" :texture="plan.material.texture" />
          {{ plan.material.name }}
        </h3>
        <span class="text-muted-foreground text-xs tabular-nums">
          Chapa de {{ formatDims(plan.stock.length, plan.stock.width) }} ·
          {{ plan.sheets.length }} {{ plan.sheets.length === 1 ? 'chapa' : 'chapas' }} ·
          aproveitamento {{ percent(plan.utilization) }}
        </span>
      </header>

      <p v-if="plan.composed.length" class="flex items-start gap-1.5 rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-xs">
        <TriangleAlert class="mt-0.5 size-3.5 shrink-0 text-amber-600" />
        <span>
          Maiores que a chapa, cortadas em pedaços para emendar:
          {{ plan.composed.map(c => `${bom.codeOf(c.part.uid)} ${c.part.name} (${c.pieces} pedaços)`).join('; ') }}.
        </span>
      </p>
      <p v-if="plan.unplaced.length" class="border-destructive/40 bg-destructive/10 text-destructive rounded-md border px-2.5 py-1.5 text-xs">
        Não cabem em nenhuma chapa: {{ plan.unplaced.map(p => `${bom.pieceLabel(p)} ${p.name}`).join('; ') }}.
      </p>

      <div class="grid gap-4" :class="print ? 'grid-cols-2' : 'md:grid-cols-2'">
        <figure v-for="sheet in plan.sheets" :key="sheet.index" class="grid gap-1.5 break-inside-avoid">
          <figcaption class="flex items-baseline justify-between gap-2 text-xs tabular-nums">
            <span class="font-medium">Chapa {{ sheet.index + 1 }} de {{ plan.sheets.length }}</span>
            <span class="text-muted-foreground">
              {{ percent(sheet.utilization) }} usado<template v-if="sheet.largestOffcut"> · maior sobra {{ formatDims(sheet.largestOffcut.length, sheet.largestOffcut.width) }}</template><template v-if="sheet.trim === 0"> · sem refilo</template>
            </span>
          </figcaption>
          <CutSheetDiagram :sheet="sheet" :color="plan.material.color" :label="placed => bom.pieceLabel(placed.piece)" />
          <p class="text-muted-foreground text-[11px]">
            {{ tally(sheet) }}
          </p>
        </figure>
      </div>
    </section>

    <section
      v-for="plan in bom.plan.barPlans"
      :key="plan.material.id"
      class="grid gap-3 break-inside-avoid"
      :data-testid="`cut-plan-${plan.material.id}`"
    >
      <header class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 class="flex items-center gap-2 text-sm font-semibold">
          <ColorSwatch :color="plan.material.color" :texture="plan.material.texture" />
          {{ plan.material.name }}
        </h3>
        <span class="text-muted-foreground text-xs tabular-nums">
          Barra de {{ formatNumber(plan.barLength) }} mm ·
          {{ plan.bars.length }} {{ plan.bars.length === 1 ? 'barra' : 'barras' }} ·
          aproveitamento {{ percent(plan.utilization) }}
        </span>
      </header>
      <p v-if="plan.composed.length" class="flex items-start gap-1.5 rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-xs">
        <TriangleAlert class="mt-0.5 size-3.5 shrink-0 text-amber-600" />
        <span>
          Maiores que a barra, emendadas com solda:
          {{ plan.composed.map(c => `${bom.codeOf(c.part.uid)} ${c.part.name} (${c.pieces} pedaços)`).join('; ') }}.
        </span>
      </p>
      <CutBarDiagram :bars="plan.bars" :color="plan.material.color" :label="piece => bom.pieceLabel(piece)" :ends="piece => bom.endsOf(piece)" />
    </section>

    <section v-for="plan in bom.plan.loosePlans" :key="plan.material.id" class="grid gap-2">
      <h3 class="flex items-center gap-2 text-sm font-semibold">
        <ColorSwatch :color="plan.material.color" :texture="plan.material.texture" />
        {{ plan.material.name }}
      </h3>
      <p class="text-muted-foreground text-xs">
        Sem medida de estoque cadastrada, então não há plano de corte: conte uma unidade por peça
        ({{ plan.pieces.map(p => bom.pieceLabel(p)).join(', ') }}). Cadastre o tamanho da chapa ou da barra em Materiais.
      </p>
    </section>

    <p v-if="!bom.plan.materials.length" class="text-muted-foreground text-sm">
      Sem peças para cortar.
    </p>
  </div>
</template>
