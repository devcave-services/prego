<script setup lang="ts">
import type { Shape, ShapeFace } from '@/lib/shapes'

/** Draws a piece or a module (see `lib/shapes.ts`) in the current text colour, with the piece in the colour of the 3D selection. */
defineProps<{ shape: Shape }>()

const PIECE = 'var(--shape-piece)'
const TINT: Record<ShapeFace['tone'], { color: string, front: number, top: number, right: number, line: number }> = {
  piece: { color: PIECE, front: 34, top: 20, right: 52, line: 100 },
  panel: { color: 'currentColor', front: 10, top: 5, right: 20, line: 70 },
  front: { color: 'currentColor', front: 16, top: 8, right: 26, line: 80 },
  glass: { color: PIECE, front: 22, top: 12, right: 32, line: 85 },
  ghost: { color: 'currentColor', front: 4, top: 2, right: 8, line: 32 },
}

function mix(tone: ShapeFace['tone'], amount: number): string {
  return `color-mix(in oklab, ${TINT[tone].color} ${amount}%, var(--card))`
}

function style({ tone, side }: ShapeFace) {
  const fill = side === 'handle' ? 'none' : mix(tone, TINT[tone][side])

  return { fill, stroke: mix(tone, TINT[tone].line), fillOpacity: tone === 'glass' ? 0.55 : undefined }
}
</script>

<template>
  <svg :viewBox="shape.viewBox" xmlns="http://www.w3.org/2000/svg" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">
    <path
      v-for="(face, i) in shape.faces"
      :key="i"
      :d="face.d"
      :style="style(face)"
      :stroke-width="face.side === 'handle' ? 2 : 1.25"
      vector-effect="non-scaling-stroke"
    />
  </svg>
</template>
