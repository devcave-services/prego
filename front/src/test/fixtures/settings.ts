import type { AnalysisSettings } from '@/engine'
import type { Settings } from '@/types'
import { analysisSettings } from '@/engine'

const timestamp = '2026-12-01T12:00:00.000Z'

export const settingsSeed: Settings = {
  id: 1,
  tenant_id: 1,
  currency: 'EUR',
  oversize_policy: 'alert',
  waste_percentage: 10,
  saw_kerf_mm: 3,
  door_gap_mm: 3,
  edge_gap_mm: 1.5,
  light_load_kg_m2: 20,
  medium_load_kg_m2: 50,
  heavy_load_kg_m2: 120,
  hidden_modules: [],
  created_at: timestamp,
  updated_at: timestamp,
}

export const analysisSeed: AnalysisSettings = analysisSettings(settingsSeed)
