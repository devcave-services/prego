import type { ComputedRef } from 'vue'
import { computed } from 'vue'
import { useTheme } from '@/composables/useTheme'

/** Colours of everything a 3D viewport draws that isn't a material: background, grid, labels, walls. */
export interface ViewportPalette {
  dark: boolean
  background: string
  gridMajor: string
  gridMinor: string
  shadowOpacity: number
  skyLight: string
  groundLight: string
  hemisphereIntensity: number
  sunIntensity: number
  /** Strength of the surroundings' light and reflections. */
  environmentIntensity: number
  label: string
  labelMuted: string
  dimension: string
  /** Room walls in 3D and on the plan. */
  wall: string
  wallEdge: string
  wallPlan: string
  /** The wall drawn behind wall-mounted furniture. */
  backdrop: string
  partEdge: string
  partEdgeOpacity: number
}

/** Outlines and glow of what is selected: the primary colour, bright enough to show on wood and paint. */
export const SELECTED = '#ff6f14'

export const LIGHT_PALETTE: ViewportPalette = {
  dark: false,
  background: '#f5f1ed',
  gridMajor: '#cbbfb8',
  gridMinor: '#e6ded8',
  shadowOpacity: 0.12,
  skyLight: '#ffffff',
  groundLight: '#b8b2a7',
  hemisphereIntensity: 0.45,
  sunIntensity: 1.35,
  environmentIntensity: 0.42,
  label: '#331d14',
  labelMuted: '#604b41',
  dimension: '#604b41',
  wall: '#f7f4f0',
  wallEdge: '#a8988f',
  wallPlan: '#4b342b',
  backdrop: '#e7e5e4',
  partEdge: '#331d14',
  partEdgeOpacity: 0.35,
}

export const DARK_PALETTE: ViewportPalette = {
  dark: true,
  background: '#2b211d',
  gridMajor: '#574740',
  gridMinor: '#3a2e29',
  shadowOpacity: 0.35,
  skyLight: '#e4e4e7',
  groundLight: '#3f3a33',
  hemisphereIntensity: 0.4,
  sunIntensity: 1.2,
  environmentIntensity: 0.4,
  label: '#f8f1eb',
  labelMuted: '#cdbdb5',
  dimension: '#cdbdb5',
  wall: '#75655d',
  wallEdge: '#9d8c83',
  wallPlan: '#e0d6d0',
  backdrop: '#54463f',
  partEdge: '#140b07',
  partEdgeOpacity: 0.55,
}

/** Only a trace of daylight, so the lamps do the lighting; walls stay pale to show it. */
export const NIGHT_PALETTE: ViewportPalette = {
  ...DARK_PALETTE,
  background: '#17100d',
  shadowOpacity: 0,
  hemisphereIntensity: 0.1,
  sunIntensity: 0.05,
  environmentIntensity: 0.07,
  wall: '#e4e1da',
  wallEdge: '#57534e',
}

export function useViewportPalette(): ComputedRef<ViewportPalette> {
  const { isDark } = useTheme()

  return computed(() => (isDark.value ? DARK_PALETTE : LIGHT_PALETTE))
}
