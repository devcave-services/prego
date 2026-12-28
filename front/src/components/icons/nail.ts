import type { FunctionalComponent, SVGAttributes } from 'vue'
import { h } from 'vue'

/** The nail ("prego") of the brand as an outline, drawn like the lucide icons (24 × 24, stroke = currentColor). */
export const NailIcon: FunctionalComponent<SVGAttributes> = (_, { attrs }) => h('svg', {
  'xmlns': 'http://www.w3.org/2000/svg',
  'width': 24,
  'height': 24,
  'viewBox': '0 0 24 24',
  'fill': 'none',
  'stroke': 'currentColor',
  'stroke-width': 2,
  'stroke-linecap': 'round',
  'stroke-linejoin': 'round',
  'aria-hidden': 'true',
  ...attrs,
}, [h('g', { transform: 'rotate(45 12 12)' }, [
  h('rect', { x: 6.5, y: 1.5, width: 11, height: 4, rx: 2 }),
  h('path', { d: 'M10 5.5V18l2 4 2-4V5.5' }),
])])
NailIcon.displayName = 'NailIcon'
