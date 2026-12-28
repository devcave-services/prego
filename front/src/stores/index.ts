import { api } from '@/api'
import { Standards } from '@/domain/standards'
import { useFurnitureStore } from './furniture'
import { useFurnitureModulesStore } from './furnitureModules'
import { useHousesStore } from './houses'
import { useMaterialsStore } from './materials'
import { usePartTemplatesStore } from './partTemplates'
import { useRoomTypesStore } from './roomTypes'
import { useSceneModelsStore } from './sceneModels'
import { useSettingsStore } from './settings'

export { useFurnitureModulesStore, useFurnitureStore, useHousesStore, useMaterialsStore, usePartTemplatesStore, useRoomTypesStore, useSceneModelsStore, useSettingsStore }
export { clone } from './ResourceCollection'
export type { LoadStatus } from './ResourceCollection'

/** The figures the analysis works with, which the administrators keep. */
export async function loadStandards() {
  Standards.use(await api.standards.get())
}

/** What every page counts on: what materials withstand, the tenant's settings and the kinds of room. */
export async function openWorkspace() {
  await Promise.all([
    loadStandards(),
    useSettingsStore().load(),
    useRoomTypesStore().load(),
  ])
}

/** Forgets the tenant's data (on logout, an expired token or when the user goes to another tenant). */
export function clearTenantData() {
  useMaterialsStore().clear()
  useFurnitureStore().clear()
  useFurnitureModulesStore().clear()
  useHousesStore().clear()
  usePartTemplatesStore().clear()
  useRoomTypesStore().clear()
  useSceneModelsStore().clear()
  useSettingsStore().clear()
}

/** Creates the example workshop for the current tenant and reloads everything. */
export async function addSampleData() {
  const created = await api.sampleData.create()

  await Promise.all([
    useMaterialsStore().load(true),
    useFurnitureStore().load(true),
    useHousesStore().load(true),
    usePartTemplatesStore().load(true),
  ])

  return created
}
