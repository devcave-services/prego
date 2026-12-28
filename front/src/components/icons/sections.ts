import type { FunctionalComponent, SVGAttributes } from 'vue'
import type { SectionShape } from '@/types'
import { h } from 'vue'

/** Outline of each cross-section, drawn in a 24 × 24 box like the lucide icons (stroke = currentColor). */
const PATHS: Record<SectionShape, string> = {
  square: 'M5 5h14v14H5z M8 8h8v8H8z',
  rectangular: 'M3 7h18v10H3z M6 10h12v4H6z',
  round: 'M12 4a8 8 0 1 0 0 16a8 8 0 1 0 0-16z M12 7.5a4.5 4.5 0 1 0 0 9a4.5 4.5 0 1 0 0-9z',
  angle: 'M5 4v16h15v-4H9V4z',
  flat: 'M3 10h18v4H3z',
  channel: 'M4 5v14h16V5h-4v10H8V5z',
}

function sectionIcon(shape: SectionShape): FunctionalComponent<SVGAttributes> {
  const icon: FunctionalComponent<SVGAttributes> = (_, { attrs }) => h('svg', {
    'xmlns': 'http://www.w3.org/2000/svg',
    'width': 24,
    'height': 24,
    'viewBox': '0 0 24 24',
    'fill': 'none',
    'stroke': 'currentColor',
    'stroke-width': 1.75,
    'stroke-linejoin': 'round',
    'fill-rule': 'evenodd',
    ...attrs,
  }, [h('path', { d: PATHS[shape], fill: 'currentColor', 'fill-opacity': 0.18 })])
  icon.displayName = `Section${shape}`

  return icon
}

export const SECTION_ICONS: Record<SectionShape, FunctionalComponent<SVGAttributes>> = {
  square: sectionIcon('square'),
  rectangular: sectionIcon('rectangular'),
  round: sectionIcon('round'),
  angle: sectionIcon('angle'),
  flat: sectionIcon('flat'),
  channel: sectionIcon('channel'),
}
