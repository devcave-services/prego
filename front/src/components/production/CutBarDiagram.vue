<script setup lang="ts">
import type { BarLayout, CutPiece, SlantedEnd } from '@/domain/production'
import { formatNumber } from '@/lib/format'

/** The stock bars of one tube or profile, each with its cuts in order from the start of the bar. */
defineProps<{
  bars: BarLayout[]
  color: string
  label: (piece: CutPiece) => string
  /** How each end is cut, to draw the slanted ones. */
  ends: (piece: CutPiece) => [SlantedEnd | null, SlantedEnd | null]
}>()

function percent(value: number, total: number): string {
  return `${(value / total) * 100}%`
}

/** The outline of a piece: its long points at the ends, the saw lines going in from there. */
function outline(length: number, [start, end]: [SlantedEnd | null, SlantedEnd | null]): string | undefined {
  if (!start && !end)
    return undefined

  const from = (above: boolean) => start && start.longAbove !== above ? percent(start.depth, length) : '0%'
  const to = (above: boolean) => end && end.longAbove !== above ? percent(length - end.depth, length) : '100%'

  return `polygon(${from(true)} 0, ${to(true)} 0, ${to(false)} 100%, ${from(false)} 100%)`
}
</script>

<template>
  <div class="grid gap-2">
    <div v-for="bar in bars" :key="bar.index" class="grid gap-1" data-testid="cut-bar">
      <div class="text-muted-foreground flex items-baseline justify-between text-[11px] tabular-nums">
        <span class="text-foreground font-medium">Barra {{ bar.index + 1 }} de {{ bars.length }}</span>
        <span>{{ formatNumber(bar.utilization * 100) }}% · sobra {{ formatNumber(bar.remaining) }} mm</span>
      </div>
      <div class="bg-muted relative h-8 overflow-hidden rounded-sm border">
        <div
          v-for="cut in bar.cuts"
          :key="cut.piece.id"
          class="absolute inset-y-0 flex min-w-0 flex-col items-center justify-center border-r px-0.5 text-center leading-none"
          :class="cut.piece.oversize ? 'outline-2 -outline-offset-2 outline-amber-500 outline-dashed' : ''"
          :style="{ left: percent(cut.start, bar.length), width: percent(cut.length, bar.length), background: color, borderColor: 'var(--background)', clipPath: outline(cut.length, ends(cut.piece)) }"
          :title="`${label(cut.piece)} · ${cut.piece.name} · ${formatNumber(cut.length)} mm`"
        >
          <span class="max-w-full truncate rounded-sm bg-white/85 px-1 text-[10px] font-semibold text-neutral-900">{{ label(cut.piece) }}</span>
          <span class="mt-0.5 max-w-full truncate rounded-sm bg-white/70 px-1 text-[9px] text-neutral-800 tabular-nums">{{ formatNumber(cut.length) }}</span>
        </div>
      </div>
    </div>
  </div>
</template>
