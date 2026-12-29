import type { Ref } from 'vue'
import type { BuildRequest } from '@/api'
import type { Build, BuiltModule, FurnitureModuleInput, Param } from '@/types'
import { watchDebounced } from '@vueuse/core'
import { computed, ref, shallowRef, watch } from 'vue'
import { api, ApiError, isBuilt } from '@/api'
import { MODULE_SIZE_LIMITS, moduleInput } from '@/domain/modules'
import { analyzeFurniture } from '@/engine'
import { useMaterialsStore, useSettingsStore } from '@/stores'

export const SIZE_FIELDS = [
  { key: 'width_mm', label: 'Largura' },
  { key: 'height_mm', label: 'Altura' },
  { key: 'depth_mm', label: 'Profundidade' },
] as const

type SizeKey = typeof SIZE_FIELDS[number]['key']

/** What people choose about a module with a recipe. */
export type ModuleChoice = Pick<BuiltModule, SizeKey | 'material_id' | 'back_material_id'> & { params: Record<string, number> }

/** An arrow held down goes through many sizes; only the last one needs building. */
const SETTLE_MS = 250

/**
 * A module being made to size: the choices, what the API builds from them and
 * what the analysis thinks of it. Starts over when it's opened or `module` changes.
 */
export function useModuleBuild(module: Ref<BuiltModule | null>, open: Ref<boolean>) {
  const materials = useMaterialsStore()
  const settings = useSettingsStore()

  const choice = ref<ModuleChoice>(startingFrom(module.value))
  const build = shallowRef<Build | null>(null)
  const building = ref(false)
  let latest = 0

  const params = computed<Param[]>(() => module.value?.recipe?.params ?? [])
  const isValidSize = computed(() => SIZE_FIELDS.every(({ key }) => choice.value[key] >= least(key) && choice.value[key] <= MODULE_SIZE_LIMITS.max))
  const error = computed(() => {
    if (!isValidSize.value)
      return `Use medidas de ${MODULE_SIZE_LIMITS.min} a ${MODULE_SIZE_LIMITS.max} mm.`

    return build.value && !isBuilt(build.value) ? build.value.error : null
  })

  /** The module as chosen; null while it's being built or can't be. */
  const result = computed<BuiltModule | null>(() => {
    if (!module.value || error.value || !build.value || !isBuilt(build.value))
      return null
    const { params: _, ...chosen } = choice.value

    return { ...module.value, ...chosen, ...build.value, unavailable: null }
  })
  const problems = computed(() => (result.value
    ? analyzeFurniture(result.value, materials.byId, settings.analysis).checks.filter(c => c.level !== 'info')
    : []))

  /** Panels that are thin by nature (a slat panel, a headboard) may be thinner than a cabinet. */
  function least(key: SizeKey): number {
    return Math.min(MODULE_SIZE_LIMITS.min, module.value?.[key] ?? MODULE_SIZE_LIMITS.min)
  }

  /** The module with these choices as its usual ones, still able to be made in other sizes. */
  function input(): FurnitureModuleInput | null {
    const { value: chosen } = result
    if (!chosen?.recipe)
      return null
    const recipe = { ...chosen.recipe, params: params.value.map(p => ({ ...p, default: choice.value.params[p.key] ?? p.default })) }

    return moduleInput({ ...chosen, recipe })
  }

  async function run() {
    const request = ++latest
    if (!module.value || !open.value || !isValidSize.value)
      return

    const order: BuildRequest = { ...choice.value, module_id: module.value.id }
    building.value = true
    let answer: Build
    try {
      const [built] = await api.builds.create([order])
      answer = built!
    }
    catch (failure) {
      answer = { error: ApiError.from(failure).describe() }
    }
    // A newer choice is on its way...
    if (request !== latest)
      return
    build.value = answer
    building.value = false
  }

  watch([module, open], () => {
    if (!open.value)
      return
    build.value = null
    choice.value = startingFrom(module.value)
    void run()
  }, { immediate: true })
  watchDebounced(choice, run, { deep: true, debounce: SETTLE_MS })

  return { choice, params, result, error, problems, building, least, input }
}

export type ModuleBuild = ReturnType<typeof useModuleBuild>

function startingFrom(module: BuiltModule | null): ModuleChoice {
  return {
    width_mm: module?.width_mm ?? 0,
    height_mm: module?.height_mm ?? 0,
    depth_mm: module?.depth_mm ?? 0,
    material_id: module?.material_id ?? null,
    back_material_id: module?.back_material_id ?? null,
    params: Object.fromEntries((module?.recipe?.params ?? []).map(p => [p.key, p.default])),
  }
}
