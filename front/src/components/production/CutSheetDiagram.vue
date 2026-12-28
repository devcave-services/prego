<script setup lang="ts">
import type { PlacedPiece, SheetLayout } from '@/domain/production'
import { computed, useId } from 'vue'
import { formatNumber } from '@/lib/format'

/**
 * One stock sheet seen from above, to scale: the pieces cut from it (with the
 * cut-list code and size), the trimmed border and the waste hatched.
 */
const props = defineProps<{
  sheet: SheetLayout
  /** Material colour, used to fill the pieces. */
  color: string
  label: (placed: PlacedPiece) => string
}>()

const id = useId()
const hatch = `hatch-${id}`

const ink = computed(() => readableOn(props.color))

/**
 * Labels are sized to the sheet (so they read at any zoom) and laid along the
 * piece's longer free direction; slivers too thin for text keep only the
 * caption under the sheet.
 */
const pieces = computed(() => {
  const minFont = props.sheet.length * 0.02
  const maxFont = props.sheet.length * 0.032

  return props.sheet.pieces.map((placed) => {
    const code = props.label(placed)
    const size = `${formatNumber(placed.length)} × ${formatNumber(placed.width)}`
    const cx = placed.x + placed.length / 2
    const cy = placed.y + placed.width / 2
    const fit = (along: number, across: number) => {
      const font = Math.min(maxFont, Math.max(minFont, across / 3.2))
      const codeWidth = code.length * 0.62 * font
      const sizeWidth = size.length * 0.5 * font * 0.72
      return {
        font,
        code: codeWidth <= along * 0.92 && font * 1.1 <= across,
        size: sizeWidth <= along * 0.92 && font * 2.4 <= across,
      }
    }

    const flat = fit(placed.length, placed.width)
    const upright = fit(placed.width, placed.length)
    const vertical = !flat.code || (!flat.size && upright.size)
    const chosen = vertical ? upright : flat

    return {
      placed,
      key: placed.piece.id,
      font: chosen.font,
      cx,
      cy,
      transform: vertical ? `rotate(-90 ${cx} ${cy})` : undefined,
      code,
      size,
      showCode: chosen.code,
      showSize: chosen.code && chosen.size,
      warn: placed.piece.oversize === true,
    }
  })
})

/** Black or white text, whichever reads better on the material colour. */
function readableOn(hex: string): string {
  const match = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(hex)
  if (!match)
    return '#111827'

  const [r, g, b] = match.slice(1).map(c => Number.parseInt(c, 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  const luminance = 0.2126 * r! + 0.7152 * g! + 0.0722 * b!

  return luminance > 0.3 ? '#111827' : '#ffffff'
}
</script>

<template>
  <svg
    :viewBox="`-4 -4 ${sheet.length + 8} ${sheet.width + 8}`"
    class="text-muted-foreground block h-auto w-full"
    role="img"
    :aria-label="`Chapa ${sheet.index + 1}: ${sheet.pieces.length} peças`"
    data-testid="cut-sheet"
  >
    <defs>
      <pattern :id="hatch" width="40" height="40" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <line x1="0" y1="0" x2="0" y2="40" stroke="currentColor" stroke-width="6" stroke-opacity="0.22" />
      </pattern>
    </defs>

    <rect :width="sheet.length" :height="sheet.width" fill="var(--muted)" />
    <rect :width="sheet.length" :height="sheet.width" :fill="`url(#${hatch})`" />
    <rect
      v-if="sheet.trim > 0"
      :x="sheet.trim"
      :y="sheet.trim"
      :width="sheet.length - 2 * sheet.trim"
      :height="sheet.width - 2 * sheet.trim"
      fill="none"
      stroke="currentColor"
      stroke-opacity="0.5"
      stroke-width="3"
      stroke-dasharray="24 16"
    />

    <g v-for="p in pieces" :key="p.key">
      <rect
        :x="p.placed.x"
        :y="p.placed.y"
        :width="p.placed.length"
        :height="p.placed.width"
        :fill="color"
        stroke="var(--foreground)"
        stroke-opacity="0.65"
        stroke-width="4"
      />
      <rect
        v-if="p.warn"
        :x="p.placed.x"
        :y="p.placed.y"
        :width="p.placed.length"
        :height="p.placed.width"
        fill="none"
        stroke="#f59e0b"
        stroke-width="12"
        stroke-dasharray="30 20"
      />
      <text
        v-if="p.showCode"
        :x="p.cx"
        :y="p.showSize ? p.cy - p.font * 0.15 : p.cy"
        :transform="p.transform"
        :font-size="p.font"
        :fill="ink"
        font-weight="600"
        text-anchor="middle"
        dominant-baseline="middle"
      >{{ p.code }}</text>
      <text
        v-if="p.showSize"
        :x="p.cx"
        :y="p.cy + p.font * 0.85"
        :transform="p.transform"
        :font-size="p.font * 0.72"
        :fill="ink"
        fill-opacity="0.85"
        text-anchor="middle"
        dominant-baseline="middle"
      >{{ p.size }}</text>
    </g>

    <rect :width="sheet.length" :height="sheet.width" fill="none" stroke="var(--foreground)" stroke-opacity="0.8" stroke-width="5" />
  </svg>
</template>
