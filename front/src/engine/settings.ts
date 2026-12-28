import type { LoadProfile, Settings } from '@/types'

/** Room the user wants around doors and drawer fronts. */
export interface GapSettings {
  /** Between a door or drawer front and whatever is beside it. */
  door: number
  /** From a door or drawer front to the furniture's outline. */
  edge: number
}

/** What the analysis takes from the settings. */
export interface AnalysisSettings {
  gaps: GapSettings
  /** Content on shelves and other horizontal surfaces, kg/m². */
  loads: Record<LoadProfile, number>
}

export function analysisSettings(settings: Settings): AnalysisSettings {
  return {
    gaps: { door: settings.door_gap_mm, edge: settings.edge_gap_mm },
    loads: { light: settings.light_load_kg_m2, medium: settings.medium_load_kg_m2, heavy: settings.heavy_load_kg_m2 },
  }
}
